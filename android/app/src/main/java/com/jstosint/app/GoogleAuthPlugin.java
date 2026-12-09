package com.jstosint.app;

import android.app.Activity;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.os.Build;
import android.os.CancellationSignal;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialInterruptedException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.NoCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "GoogleAuth")
public class GoogleAuthPlugin extends Plugin {

    @PluginMethod
    public void signIn(PluginCall call) {
        final String serverClientId = call.getString("serverClientId", "").trim();
        if (serverClientId.isEmpty()) {
            call.reject("Web OAuth Client ID tidak ditemukan pada konfigurasi Firebase.", "MISSING_CLIENT_ID");
            return;
        }

        final Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity Android tidak aktif.", "NO_ACTIVITY");
            return;
        }

        activity.runOnUiThread(() -> {
            final AtomicBoolean settled = new AtomicBoolean(false);
            try {
                CredentialManager credentialManager = CredentialManager.create(activity);
                GetSignInWithGoogleOption googleOption = new GetSignInWithGoogleOption.Builder(serverClientId)
                        .build();

                GetCredentialRequest request = new GetCredentialRequest.Builder()
                        .addCredentialOption(googleOption)
                        .build();

                credentialManager.getCredentialAsync(
                        activity,
                        request,
                        new CancellationSignal(),
                        ContextCompat.getMainExecutor(activity),
                        new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                            @Override
                            public void onResult(@NonNull GetCredentialResponse result) {
                                if (!settled.compareAndSet(false, true)) return;
                                Credential credential = result.getCredential();
                                if (credential instanceof CustomCredential) {
                                    CustomCredential customCredential = (CustomCredential) credential;
                                    if (GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(customCredential.getType())) {
                                        try {
                                            GoogleIdTokenCredential googleCred =
                                                    GoogleIdTokenCredential.createFrom(customCredential.getData());
                                            JSObject ret = new JSObject();
                                            ret.put("idToken", googleCred.getIdToken());
                                            ret.put("email", googleCred.getId());
                                            if (googleCred.getDisplayName() != null) {
                                                ret.put("displayName", googleCred.getDisplayName());
                                            }
                                            if (googleCred.getProfilePictureUri() != null) {
                                                ret.put("photoUrl", googleCred.getProfilePictureUri().toString());
                                            }
                                            call.resolve(ret);
                                            return;
                                        } catch (Exception e) {
                                            String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                                            call.reject("Gagal membaca token Google Sign-In: " + msg, "TOKEN_PARSE_ERROR");
                                            return;
                                        }
                                    }
                                }
                                call.reject("Tipe kredensial Google tidak dikenali.", "UNEXPECTED_CREDENTIAL");
                            }

                            @Override
                            public void onError(@NonNull GetCredentialException e) {
                                if (!settled.compareAndSet(false, true)) return;
                                String code = "CREDENTIAL_ERROR";
                                if (e instanceof GetCredentialCancellationException) {
                                    code = "CANCELLED";
                                } else if (e instanceof NoCredentialException) {
                                    code = "NO_CREDENTIAL";
                                } else if (e instanceof GetCredentialProviderConfigurationException) {
                                    code = "PROVIDER_CONFIG";
                                } else if (e instanceof GetCredentialInterruptedException) {
                                    code = "INTERRUPTED";
                                }
                                String rawMsg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                                call.reject(rawMsg, code);
                            }
                        }
                );
            } catch (Exception ex) {
                if (settled.compareAndSet(false, true)) {
                    String msg = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
                    call.reject(msg, "INIT_ERROR");
                }
            }
        });
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            final AtomicBoolean settled = new AtomicBoolean(false);
            try {
                CredentialManager credentialManager = CredentialManager.create(activity);
                ClearCredentialStateRequest clearRequest = new ClearCredentialStateRequest();
                credentialManager.clearCredentialStateAsync(
                        clearRequest,
                        null,
                        ContextCompat.getMainExecutor(activity),
                        new CredentialManagerCallback<Void, ClearCredentialException>() {
                            @Override
                            public void onResult(Void result) {
                                if (settled.compareAndSet(false, true)) {
                                    call.resolve();
                                }
                            }

                            @Override
                            public void onError(@NonNull ClearCredentialException e) {
                                if (settled.compareAndSet(false, true)) {
                                    call.resolve();
                                }
                            }
                        }
                );
            } catch (Exception ignored) {
                if (settled.compareAndSet(false, true)) {
                    call.resolve();
                }
            }
        });
    }

    @PluginMethod
    public void getSigningInfo(PluginCall call) {
        JSObject ret = new JSObject();
        Activity activity = getActivity();
        if (activity == null) {
            ret.put("packageName", "com.jstosint.app");
            ret.put("sha1", "");
            ret.put("sha256", "");
            call.resolve(ret);
            return;
        }

        String packageName = activity.getPackageName();
        ret.put("packageName", packageName);
        String sha1 = "";
        String sha256 = "";

        try {
            PackageManager pm = activity.getPackageManager();
            Signature[] signatures = getAppSignatures(pm, packageName);
            if (signatures != null && signatures.length > 0) {
                byte[] certBytes = signatures[0].toByteArray();
                sha1 = digestHex(certBytes, "SHA-1");
                sha256 = digestHex(certBytes, "SHA-256");
            }
        } catch (Exception ignored) {
            // Return empty fingerprints if unavailable
        }

        ret.put("sha1", sha1);
        ret.put("sha256", sha256);
        call.resolve(ret);
    }

    @SuppressWarnings("deprecation")
    private Signature[] getAppSignatures(PackageManager pm, String packageName) throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageInfo info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES);
            SigningInfo signingInfo = info.signingInfo;
            if (signingInfo == null) return null;
            return signingInfo.hasMultipleSigners()
                    ? signingInfo.getApkContentsSigners()
                    : signingInfo.getSigningCertificateHistory();
        }
        PackageInfo info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES);
        return info.signatures;
    }

    private String digestHex(byte[] data, String algorithm) throws Exception {
        MessageDigest md = MessageDigest.getInstance(algorithm);
        byte[] digest = md.digest(data);
        StringBuilder sb = new StringBuilder(digest.length * 3);
        for (int i = 0; i < digest.length; i++) {
            if (i > 0) sb.append(':');
            sb.append(String.format(Locale.US, "%02X", digest[i] & 0xFF));
        }
        return sb.toString();
    }
}

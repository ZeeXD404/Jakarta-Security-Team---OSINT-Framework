package com.jstosint.app;

import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.os.Debug;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GoogleAuthPlugin.class);
        super.onCreate(savedInstanceState);

        final boolean isDebuggableBuild =
                (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;

        if (!isDebuggableBuild && (Debug.isDebuggerConnected() || Debug.waitingForDebugger())) {
            finishAffinity();
            return;
        }

        WebView.setWebContentsDebuggingEnabled(isDebuggableBuild);
        applyWebViewHardening();
    }

    @Override
    public void onResume() {
        super.onResume();
        final boolean isDebuggableBuild =
                (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (!isDebuggableBuild && (Debug.isDebuggerConnected() || Debug.waitingForDebugger())) {
            finishAffinity();
        }
    }

    private void applyWebViewHardening() {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        WebSettings settings = webView.getSettings();
        if (settings == null) return;

        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    }
}

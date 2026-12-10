# JST-OSINT V.1 Android R8 / ProGuard Hardened Obfuscation Configuration
# Repackages & aggressively obfuscates Java bytecode while preserving Capacitor Bridge,
# AndroidX Credential Manager, and WebView JS interfaces.

-repackageclasses 'o'
-allowaccessmodification
-overloadaggressively
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Strip non-error debug logs from compiled DEX
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
    public static int w(...);
}

# Keep Android entry Activity and GoogleAuthPlugin constructor + @PluginMethod targets only
# Private helper methods and internal callbacks inside GoogleAuthPlugin are obfuscated.
-keep public class com.jstosint.app.MainActivity {
    public <init>();
    public void onCreate(android.os.Bundle);
}
-keep class com.jstosint.app.GoogleAuthPlugin {
    public <init>();
    @com.getcapacitor.annotation.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}

# Preserve AndroidX Credential Manager & Google Identity Services reflection targets
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-dontwarn androidx.credentials.**
-dontwarn com.google.android.libraries.identity.googleid.**

# Keep WebView JavascriptInterface methods intact for Capacitor bridge communication
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve Android WebView client callbacks
-keepclassmembers class * extends android.webkit.WebViewClient {
    public *;
}
-keepclassmembers class * extends android.webkit.WebChromeClient {
    public *;
}

# Preserve Capacitor Bridge and internal plugin annotations/callbacks
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}
-keep class * extends com.getcapacitor.Plugin {
    public <init>();
}
-keepclassmembers class * {
    @com.getcapacitor.annotation.CapacitorPlugin *;
    @com.getcapacitor.annotation.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}

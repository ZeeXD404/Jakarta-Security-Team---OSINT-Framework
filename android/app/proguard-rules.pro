# JST-OSINT V.1 Android R8 / ProGuard Configuration
# Obfuscates Java/Kotlin classes while preserving Capacitor Bridge & WebView JS interfaces.

-keep class com.jstosint.app.MainActivity { *; }
-keep class com.jstosint.app.GoogleAuthPlugin { *; }
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }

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

# Preserve Capacitor Bridge and internal HTTP plugin reflection targets
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}
-keepclassmembers class * {
    @com.getcapacitor.annotation.CapacitorPlugin *;
    @com.getcapacitor.annotation.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}

# Hide original source file names in stack traces
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

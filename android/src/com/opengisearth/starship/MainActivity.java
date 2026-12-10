package com.opengisearth.starship;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * The whole app: one full-screen WebView on the game. The game itself (its code, models, music and sounds) comes inside the app, in assets/web,
 * served at an address of its own that never leaves the phone; the map of the Earth, the relief, the flags and the country data still come from the internet.
 * Touches reach the page as they are (several fingers at once), as do gamepads.
 */
public class MainActivity extends Activity {
    private static final String LOCAL = "appassets.androidplatform.net", HOME = "https://" + LOCAL + "/index.html?play"; // the host Android sets aside for an app's own files
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        String[][] t = { { "html", "text/html" }, { "js", "text/javascript" }, { "mjs", "text/javascript" }, { "css", "text/css" }, { "json", "application/json" },
            { "webmanifest", "application/manifest+json" }, { "geojson", "application/geo+json" }, { "png", "image/png" }, { "jpg", "image/jpeg" }, { "jpeg", "image/jpeg" },
            { "webp", "image/webp" }, { "svg", "image/svg+xml" }, { "ico", "image/x-icon" }, { "gif", "image/gif" }, { "ogg", "audio/ogg" }, { "mp3", "audio/mpeg" },
            { "wav", "audio/wav" }, { "wasm", "application/wasm" }, { "glb", "model/gltf-binary" }, { "gltf", "model/gltf+json" }, { "ktx2", "image/ktx2" },
            { "xml", "application/xml" }, { "txt", "text/plain" }, { "csv", "text/csv" }, { "woff", "font/woff" }, { "woff2", "font/woff2" }, { "ttf", "font/ttf" } };
        for (String[] p : t) TYPES.put(p[0], p[1]);
    }
    private WebView web;
    private long backAt;

    /** A file of the game, from the app's assets; anything else (or a path that tries to leave web/) is not there. */
    private WebResourceResponse local(Uri u) {
        String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
        Map<String, String> head = new HashMap<>();
        head.put("Access-Control-Allow-Origin", "*");
        if (path.contains("..")) return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", head, new ByteArrayInputStream(new byte[0]));
        int dot = path.lastIndexOf('.');
        String type = TYPES.get(dot < 0 ? "" : path.substring(dot + 1).toLowerCase());
        if (type == null) type = "application/octet-stream";
        try {
            return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") || type.endsWith("javascript") ? "utf-8" : null, 200, "OK", head, getAssets().open("web/" + path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", head, new ByteArrayInputStream(new byte[0]));
        }
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowManager.LayoutParams lp = getWindow().getAttributes(); // 90/120 Hz phones: ask for 60 Hz so rAF, the compositor and the pad polling do not run at twice the game's target rate
        lp.preferredRefreshRate = 60f;
        getWindow().setAttributes(lp);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // the game keeps its progress in localStorage
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false); s.setBuiltInZoomControls(false); s.setDisplayZoomControls(false); // two fingers are two controls, never a zoom
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return LOCAL.equals(r.getUrl().getHost()) ? local(r.getUrl()) : null; // the game's own files from inside the app; the rest from the internet
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (LOCAL.equals(u.getHost())) return false; // the game stays in the app; any other link (the donation page...) opens in the browser
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* nothing on the phone opens it */ }
                return true;
            }
        });
        setContentView(web);
        if (saved == null) web.loadUrl(HOME); else web.restoreState(saved);
    }

    @Override public void onWindowFocusChanged(boolean has) { // full screen, the system bars hidden until swiped in
        super.onWindowFocusChanged(has);
        if (has) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { web.onPause(); super.onPause(); } // the music stops with the app in the background
    @Override protected void onResume() { super.onResume(); web.onResume(); }

    @Override public void onBackPressed() { // back twice leaves: once is too easy to do by accident in the middle of a flight
        long now = System.currentTimeMillis();
        if (now - backAt < 2000) { super.onBackPressed(); return; }
        backAt = now;
        Toast.makeText(this, "Atrás otra vez para salir / Back again to leave", Toast.LENGTH_SHORT).show();
    }
}

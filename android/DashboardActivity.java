package site.umeedoflife.dashboard;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.*;
import java.util.ArrayList;
import java.util.List;

/** Separate OS application IDs keep the two WebView sessions independent. */
public final class DashboardActivity extends Activity {
    private static final int PICK_FILE = 21;
    private static final String HOST = "www.umeedoflife.site";
    private WebView page;
    private String basePath;
    private ValueCallback<Uri[]> picker;
    private LinearLayout offline;
    private ProgressBar progress;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        boolean market = getPackageName().endsWith(".marketplace");
        basePath = market ? "/apps/marketplace/" : "/apps/life/";
        int accent = Color.parseColor(market ? "#971F38" : "#07483F");
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(accent);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets pad = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(pad.left, pad.top, pad.right, pad.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        page = new WebView(this);
        root.addView(page, new FrameLayout.LayoutParams(-1, -1));
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        root.addView(progress, new FrameLayout.LayoutParams(-1, dp(3), Gravity.TOP));

        offline = new LinearLayout(this);
        offline.setOrientation(LinearLayout.VERTICAL);
        offline.setGravity(Gravity.CENTER);
        offline.setBackgroundColor(Color.WHITE);
        offline.setPadding(dp(28),dp(24),dp(28),dp(24));
        TextView title = new TextView(this);
        title.setText(getApplicationInfo().loadLabel(getPackageManager()));
        title.setTextColor(accent);
        title.setTextSize(24);
        title.setGravity(Gravity.CENTER);
        offline.addView(title);
        TextView note = new TextView(this);
        note.setPadding(0,dp(16),0,dp(20));
        note.setText("Unable to open your dashboard. Check your internet connection and try again.");
        note.setTextColor(Color.DKGRAY);
        note.setTextSize(16);
        note.setGravity(Gravity.CENTER);
        offline.addView(note);
        Button again = new Button(this);
        again.setText("Try again");
        again.setTextColor(accent);
        again.setOnClickListener(v -> loadDashboard());
        offline.addView(again);
        offline.setVisibility(View.GONE);
        root.addView(offline, new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);

        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " UmeedDashboard/2");
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, false);
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri target = request.getUrl();
                if (ownPage(target)) return false;
                if ("https".equals(target.getScheme()) || ("mailto".equals(target.getScheme()) && request.hasGesture()))
                    external(target);
                return true;
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) offline.setVisibility(View.VISIBLE);
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) offline.setVisibility(View.VISIBLE);
            }
        });
        page.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value == 100 ? View.GONE : View.VISIBLE);
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null || view.getUrl() == null || !ownPage(Uri.parse(view.getUrl()))) return false;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("*/*");
                List<String> mime = new ArrayList<>();
                for (String filter : params.getAcceptTypes()) {
                    for (String type : filter.split(",")) {
                        if (type.contains("/")) mime.add(type.trim());
                    }
                }
                // Keep the system picker on photos for banner and product images.
                boolean photosOnly = !mime.isEmpty();
                for (String type : mime) if (!type.startsWith("image/")) photosOnly = false;
                if (photosOnly) pick.setType("image/*");
                if (!mime.isEmpty()) pick.putExtra(Intent.EXTRA_MIME_TYPES, mime.toArray(new String[0]));
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                picker = callback;
                try { startActivityForResult(pick, PICK_FILE); }
                catch (ActivityNotFoundException ex) { finishPick(null); }
                return true;
            }
        });
        page.setDownloadListener((url, ua, disposition, mime, bytes) -> {
            Uri target = Uri.parse(url);
            if ("https".equals(target.getScheme())) external(target);
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        if (!handleGoogleReturn(getIntent())) loadDashboard();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleGoogleReturn(intent);
    }

    // Only accept a PKCE authorization code for this package. The matching
    // verifier stays in the WebView. Never load a URL supplied by an intent.
    private boolean handleGoogleReturn(Intent intent) {
        Uri uri = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || uri == null) return false;
        boolean verifiedLink = "https".equals(uri.getScheme()) && HOST.equals(uri.getEncodedAuthority())
            && (basePath + "google-return").equals(uri.getEncodedPath());
        boolean browserFallback = getPackageName().equals(uri.getScheme())
            && "google".equals(uri.getEncodedAuthority()) && "/return".equals(uri.getEncodedPath());
        if (!verifiedLink && !browserFallback) return false;
        String code = uri.getQueryParameter("code");
        boolean ok = code != null && code.matches("[a-zA-Z0-9_-]{20,256}") && uri.getQueryParameter("error") == null;
        offline.setVisibility(View.GONE);
        page.loadUrl("https://" + HOST + basePath + "login" + (ok ? "?code=" + Uri.encode(code) : "?cancelled=1"));
        return true;
    }

    private boolean ownPage(Uri target) {
        return "https".equals(target.getScheme()) && HOST.equals(target.getEncodedAuthority())
            && target.getEncodedPath() != null && target.getEncodedPath().startsWith(basePath);
    }
    private void loadDashboard() {
        offline.setVisibility(View.GONE);
        page.loadUrl("https://" + HOST + basePath + "login");
    }
    private int dp(int pixels) { return Math.round(getResources().getDisplayMetrics().density * pixels); }
    private void external(Uri target) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, target).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (ActivityNotFoundException ex) { Toast.makeText(this, "No app can open this link.", Toast.LENGTH_SHORT).show(); }
    }
    private void finishPick(Uri[] files) {
        ValueCallback<Uri[]> result = picker;
        picker = null;
        if (result != null) result.onReceiveValue(files);
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request != PICK_FILE) return;
        List<Uri> files = new ArrayList<>();
        if (result == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                for(int i=0;i<clip.getItemCount();i++) files.add(clip.getItemAt(i).getUri());
            } else if(data.getData()!=null) files.add(data.getData());
        }
        files.removeIf(uri -> uri == null || !"content".equals(uri.getScheme()));
        finishPick(files.isEmpty() ? null : files.toArray(new Uri[0]));
    }
    private void handleBack() {
        if (page.canGoBack() && offline.getVisibility()!=View.VISIBLE) page.goBack();
        else finish();
    }
    @Override public void onBackPressed() { handleBack(); }
    @Override protected void onPause() { CookieManager.getInstance().flush(); super.onPause(); }
    @Override protected void onDestroy() {
        finishPick(null);
        if (page != null) { page.stopLoading(); page.destroy(); }
        super.onDestroy();
    }
}

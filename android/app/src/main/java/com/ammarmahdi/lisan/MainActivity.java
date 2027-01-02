package com.ammarmahdi.lisan;

import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.util.TypedValue;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * The phone turned dark or light while the app is open (the manifest keeps the activity then). Since Android 15 the
     * system chooses the colour of the three buttons at the bottom by the window's background, and looks at it only when
     * a new one is set. Capacitor repaints the old one, so in the evening the buttons stayed dim on dark grey until the
     * next start. The clock's colour, and these buttons' on older phones: systemBars() in js/native.js.
     */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        TypedValue background = new TypedValue();
        getTheme().resolveAttribute(android.R.attr.windowBackground, background, true);
        if (background.type >= TypedValue.TYPE_FIRST_COLOR_INT && background.type <= TypedValue.TYPE_LAST_COLOR_INT) {
            getWindow().setBackgroundDrawable(new ColorDrawable(background.data));
        }
    }
}

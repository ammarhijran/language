package com.ammarmahdi.lisan;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import java.util.Calendar;

// Rotate local content without reading private WebView storage or starting a background service.
public final class DailyWidget extends AppWidgetProvider {
    private static final String[][] CARDS = {
        {"Merhaba", "Turkish · Hello"},
        {"Дякую", "Ukrainian · Thank you"},
        {"おはよう", "Japanese · Good morning"},
        {"كيف حالك؟", "Arabic · How are you?"},
        {"Görüşürüz", "Turkish · See you"},
        {"Будь ласка", "Ukrainian · Please"},
        {"また明日", "Japanese · See you tomorrow"},
        {"صباح الخير", "Arabic · Good morning"},
        {"Teşekkürler", "Turkish · Thanks"},
        {"Привіт", "Ukrainian · Hi"},
        {"ありがとう", "Japanese · Thank you"},
        {"إلى اللقاء", "Arabic · Goodbye"}
    };

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        Calendar now = Calendar.getInstance();
        int index = (now.get(Calendar.DAY_OF_YEAR) - 1) % CARDS.length;
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.daily_widget);
        views.setTextViewText(R.id.daily_title, CARDS[index][0]);
        views.setTextViewText(R.id.daily_detail, CARDS[index][1]);
        Intent open = new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(R.id.daily_card, PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(ids, views);
    }
}

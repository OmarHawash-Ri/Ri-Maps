package com.rimaps.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/** Spoken directions for src/voice.ts. Other apps' music turns down while it talks, and comes back after. */
@CapacitorPlugin(name = "Voice")
public class VoicePlugin extends Plugin {

    // Everything below is only touched on the main thread; the engine and the bridge call from others.
    private final Handler main = new Handler(Looper.getMainLooper());
    private final AudioAttributes attributes = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build();
    private final AudioFocusRequest focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        .setAudioAttributes(attributes)
        .build();
    private TextToSpeech tts;
    private boolean ready;
    // What to say once the engine has started. A newer one takes its place.
    private String waiting;
    private String language = "en-GB";
    // The newest utterance, so that the end of a replaced one does not turn the music back up.
    private int latest;

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        String lang = call.getString("lang", "en-GB");
        main.post(() -> {
            if (!text.isEmpty()) {
                language = lang;
                if (ready) utter(text);
                else {
                    waiting = text;
                    if (tts == null) start();
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            waiting = null;
            latest++;
            if (tts != null) tts.stop();
            audio().abandonAudioFocusRequest(focus);
            call.resolve();
        });
    }

    private void start() {
        tts = new TextToSpeech(getContext(), status -> main.post(() -> started(status)));
    }

    private void started(int status) {
        if (tts == null) return;
        if (status != TextToSpeech.SUCCESS) {
            // No engine for now; the next direction tries again.
            tts.shutdown();
            tts = null;
            waiting = null;
            return;
        }
        ready = true;
        tts.setAudioAttributes(attributes);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String id) {}

            @Override
            public void onDone(String id) {
                finished(id);
            }

            @Override
            public void onError(String id) {
                finished(id);
            }

            @Override
            public void onStop(String id, boolean interrupted) {
                finished(id);
            }
        });
        if (waiting != null) utter(waiting);
        waiting = null;
    }

    private void utter(String text) {
        // A phone without that English voice gets the British one.
        if (tts.setLanguage(Locale.forLanguageTag(language)) < TextToSpeech.LANG_AVAILABLE) tts.setLanguage(Locale.UK);
        String id = String.valueOf(++latest);
        // Refused during a phone call, when directions should not talk over it.
        if (audio().requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            tts.stop();
            return;
        }
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) audio().abandonAudioFocusRequest(focus);
    }

    private void finished(String id) {
        main.post(() -> {
            if (id.equals(String.valueOf(latest))) audio().abandonAudioFocusRequest(focus);
        });
    }

    private AudioManager audio() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacksAndMessages(null);
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ready = false;
        audio().abandonAudioFocusRequest(focus);
    }
}

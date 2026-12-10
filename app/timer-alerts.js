// Built-in cues stay local. Speech uses only voices marked local by Chromium.
export function createTimerAlerts({ AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext,
    speech = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance } = {}) {
    let context, disposed = false;
    const seen = new Set();
    const tones = {Chime:[660,880],Tick:[1000],Bell:[880,660,440],Alert:[880,440,880],Falling:[880,660,440,220]};
    function blip() {
        if(disposed || !AudioContext)return;
        try {context ||= new AudioContext();void context.resume();const oscillator=context.createOscillator(),gain=context.createGain(),at=context.currentTime;
            oscillator.frequency.value=540;gain.gain.setValueAtTime(.045,at);gain.gain.exponentialRampToValueAtTime(.001,at+.09);
            oscillator.connect(gain);gain.connect(context.destination);oscillator.start(at);oscillator.stop(at+.1);oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};} catch {}
    }
    function tone(name, volume, offset = 0) {
        if (disposed || !AudioContext) return;
        try {
            context ||= new AudioContext(); void context.resume();
            (tones[name] || tones.Chime).forEach((frequency,index) => {
                const oscillator = context.createOscillator(), gain = context.createGain();
                const at = context.currentTime + offset + index*.12;
                oscillator.type='sine';oscillator.frequency.value=frequency;
                gain.gain.setValueAtTime(volume*.15,at);gain.gain.exponentialRampToValueAtTime(.001,at+.18);
                oscillator.connect(gain);gain.connect(context.destination);oscillator.start(at);oscillator.stop(at+.2);
                oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
            });
        } catch { /* Audio device changes cannot interrupt parsing. */ }
    }
    return { blip, play(cues = []) {
        for (const cue of cues) {
            if (disposed || seen.has(cue.id)) continue;
            seen.add(cue.id); if (seen.size > 500) seen.delete(seen.values().next().value);
            const volume = Math.max(0,Math.min(1,Number(cue.volume)/100 || 0));
            if (!volume) continue;
            const urgent = cue.priority === 'high' || cue.priority === 'critical';
            if (cue.action === 'speak' && speech && Utterance) {
                const voices = speech.getVoices().filter(voice => voice.localService);
                if (!voices.length) continue;
                // Urgent alerts get an attention tone first; critical alerts use a
                // second local voice (when installed) so they sound different.
                if (urgent) tone(cue.priority === 'critical' ? 'Alert' : 'Chime', volume);
                const standard = voices.find(voice => voice.default) || voices[0];
                const utterance = new Utterance(String(cue.text || '').slice(0,300));
                utterance.voice = cue.priority === 'critical' ? voices.find(voice => voice !== standard) || standard : standard;
                utterance.volume = volume;
                if (cue.priority === 'critical') { utterance.rate = 1.05; utterance.pitch = 1.15; }
                // Critical alerts cut in ahead of queued routine speech.
                if (cue.priority === 'critical') speech.cancel?.();
                speech.speak(utterance);
            } else if (cue.action === 'sound' && AudioContext) {
                tone(cue.sound, volume);
                if (cue.priority === 'critical') tone(cue.sound, volume, .6);
            }
        }
    }, stop(){speech?.cancel();void context?.close();context=null;}, dispose() { disposed=true; speech?.cancel(); void context?.close(); } };
}

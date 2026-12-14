import { useRef, useState } from "react";

const VOICE_URL = "ws://localhost:8000/voice";

// Turns microphone numbers (-1 to 1) into 16-bit sound bytes for Gemini
function toPCM16(samples) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 0x7fff;
  }
  return pcm.buffer;
}
const languages = {
  en: { label: "English", prompt: "Listening… Say hello!" },
  ml: { label: "Malayalam · മലയാളം", prompt: "കേൾക്കുന്നുണ്ട്… നമസ്കാരം പറയൂ!" },
  hi: { label: "Hindi · हिंदी", prompt: "सुन रही हूँ… नमस्ते कहें!" },
};

function Voice() {
  const [language, setLanguage] = useState(() => {
    const saved = localStorage.getItem("voiceLanguage");
    return Object.hasOwn(languages, saved) ? saved : "hi";
  });
  const [connecting, setConnecting] = useState(false);
  const [on, setOn] = useState(false);
  const [captions, setCaptions] = useState({});
  const [error, setError] = useState("");
  const live = useRef({});              // remembers the open connections
  // 1. Microphone -> backend, 0.1 seconds at a time
  async function startMic(ws) {
    const micCtx = new AudioContext({ sampleRate: 16000 });
    await micCtx.audioWorklet.addModule("/mic-processor.js");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const worklet = new AudioWorkletNode(micCtx, "mic-processor");
    micCtx.createMediaStreamSource(stream).connect(worklet);
    let saved = [];
    worklet.port.onmessage = (e) => {
      saved.push(...e.data);
      if (saved.length >= 1600 && ws.readyState === WebSocket.OPEN) {
        ws.send(toPCM16(saved));
        saved = [];
      }
    };
    return { micCtx, stream };
  }
  // 2. Backend -> speakers: play each piece right after the last one
  function startSpeaker(ws) {
    const speakerCtx = new AudioContext({ sampleRate: 24000 });
    let playAt = 0;
    let playing = [];
    let newTurn = true;
    ws.onmessage = (e) => {
      if (typeof e.data === "string") {
        const msg = JSON.parse(e.data);
        if (msg.type === "caption") {
          const speaker = msg.speaker === "user" ? "user" : "buddy";
          const first = newTurn;
          setCaptions((old) => first
            ? { [speaker]: msg.text }
            : { ...old, [speaker]: (old[speaker] || "") + msg.text });
          newTurn = false;
        }
        if (msg.type === "done") newTurn = true;
        if (msg.type === "interrupted") {
          playing.forEach((s) => s.stop());
          playing = [];
          playAt = 0;
          newTurn = true;
        }
        return;
      }
      const pcm = new Int16Array(e.data);
      const sound = speakerCtx.createBuffer(1, pcm.length, 24000);
      const channel = sound.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 0x8000;
      const source = speakerCtx.createBufferSource();
      source.buffer = sound;
      source.connect(speakerCtx.destination);
      playAt = Math.max(playAt, speakerCtx.currentTime);
      source.start(playAt);
      playAt += sound.duration;
      playing.push(source);
      source.onended = () => (playing = playing.filter((s) => s !== source));
    };
    return speakerCtx;
  }
  // 3. The button: start or stop everything
  async function start() {
    setError("");
    setCaptions({});
    setConnecting(true);
    const ws = new WebSocket(`${VOICE_URL}?language=${language}`);
    ws.binaryType = "arraybuffer";
    const speakerCtx = startSpeaker(ws);
    live.current = { ws, speakerCtx };
    try {
      const { micCtx, stream } = await startMic(ws);
      live.current = { ws, speakerCtx, micCtx, stream };
    } catch (err) {
      alert("Microphone problem: " + err.message);
      return stop();
    }
    ws.onclose = () => {
      if (live.current.ws !== ws) return;
      setError("Voice disconnected. Check the backend on port 8000 and try again.");
      stop();
    };
    if (ws.readyState > WebSocket.OPEN) return ws.onclose();
    setConnecting(false);
    setOn(true);
  }

  function stop() {
    const { ws, micCtx, speakerCtx, stream } = live.current;
    live.current = {};
    ws?.close();
    stream?.getTracks().forEach((t) => t.stop());
    if (micCtx && micCtx.state !== "closed") micCtx.close();
    if (speakerCtx && speakerCtx.state !== "closed") speakerCtx.close();
    setConnecting(false);
    setOn(false);

  }
  return (
    <div className="voice">
      <div className="voice-controls">
        <fieldset disabled={connecting || on}>
          <legend>Voice language</legend>
          {Object.entries(languages).map(([code, option]) => (
            <label key={code}>
              <input type="radio" name="voice-language" value={code}
                checked={language === code}
                onChange={() => {
                  setLanguage(code);
                  localStorage.setItem("voiceLanguage", code);
                  setCaptions({});
                  setError("");
                }} />
              {option.label}
            </label>
          ))}
        </fieldset>
        <button className={on ? "talk on" : "talk"} disabled={connecting} onClick={on ? stop : start}>
          {on ? "⏹ Stop" : connecting ? "Connecting…" : "🎙 Talk to Study Buddy"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {on && !captions.user && !captions.buddy && <p className="caption">{languages[language].prompt}</p>}
      <div aria-live="polite">
        {captions.user && <p className="caption"><strong>You:</strong> {captions.user}</p>}
        {captions.buddy && <p className="caption"><strong>Study Buddy:</strong> <span lang={language}>{captions.buddy}</span></p>}
      </div>
    </div>
  );
}

export default Voice;

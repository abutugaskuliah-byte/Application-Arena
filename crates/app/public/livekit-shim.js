/**
 * Jembatan LiveKit minimal untuk panggilan GRUP Rimbun.
 * Muat livekit-client (UMD) bila belum ada, lalu sambungkan ke ruang
 * dengan token dari backend. Hanya untuk WebRTC — tanpa logika aplikasi.
 */
(function () {
  function ensureClient() {
    if (window.LiveKitClient) return Promise.resolve(window.LiveKitClient);
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://unpkg.com/livekit-client@2.5.3/dist/livekit-client.umd.js";
      s.onload = () => resolve(window.LiveKitClient);
      s.onerror = () => reject(new Error("livekit-client gagal dimuat"));
      document.body.appendChild(s);
    });
  }

  let room = null;

  window.RimbunLiveKit = {
    /** opts = { url, token, room, kind } */
    async join(opts) {
      const Client = await ensureClient();
      room = new Client.Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true },
      });

      room.on(Client.RoomEvent.TrackSubscribed, (track, publication, participant) => {
        const el = document.createElement(track.kind === "audio" ? "audio" : "video");
        el.autoplay = true;
        el.playsInline = true;
        if (track.kind === "audio") el.style.display = "none";
        track.attach(el);
        const tile = document.getElementById("lk-" + participant.identity) ||
          document.getElementById("lk-stage");
        if (tile) tile.appendChild(el);
      });
      room.on(Client.RoomEvent.TrackUnsubscribed, (_t, _p, participant) => {
        const tile = document.getElementById("lk-" + participant.identity);
        if (tile) tile.innerHTML = "";
      });
      room.on(Client.RoomEvent.Disconnected, () => {
        room = null;
      });

      await room.connect(opts.url, opts.token);

      // Terbitkan media lokal sesuai jenis panggilan.
      const publishOpts = {};
      if (opts.kind === "audio") {
        publishOpts.audio = true;
        publishOpts.video = false;
      } else {
        publishOpts.audio = true;
        publishOpts.video = true;
      }
      await room.localParticipant.setMicrophoneEnabled(true);
      if (opts.kind !== "audio") {
        await room.localParticipant.setCameraEnabled(true);
      }
      const _ = publishOpts;

      // Taruh stream lokal di kotak lokal.
      const localEl = document.getElementById("lk-local");
      if (localEl) {
        const cam = room.localParticipant.getTrackPublication(
          Client.Track.Source.Camera
        );
        if (cam && cam.track) {
          const v = document.createElement("video");
          v.autoplay = true;
          v.muted = true;
          v.playsInline = true;
          v.classList.add("local");
          cam.track.attach(v);
          localEl.appendChild(v);
        }
      }
      return true;
    },

    leave() {
      if (room) {
        try {
          room.disconnect();
        } catch (e) {}
        room = null;
      }
      ["lk-stage", "lk-local"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = "";
      });
    },

    setMic(on) {
      if (room) room.localParticipant.setMicrophoneEnabled(!!on);
    },
    setCamera(on) {
      if (room) room.localParticipant.setCameraEnabled(!!on);
    },
  };
})();

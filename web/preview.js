// Optional camera preview, for framing yourself and for recording a demo.
// The browser shows its own copy of the camera; frames stay in this page and are never sent
// or saved. Tone's readings still come from the SmartSpectra SDK, which opens the camera itself.
(function () {
  let stream = null;

  async function start(video, status) {
    if (stream) return true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      video.srcObject = stream;
      await video.play().catch(() => {});
      status.textContent = '';
      return true;
    } catch (e) {
      status.textContent = e && e.name === 'NotAllowedError'
        ? 'The browser was not allowed to use the camera. Allow it in the address bar, or leave the preview off: Tone works without it.'
        : `Preview unavailable (${(e && e.name) || 'error'}). Tone works without it.`;
      return false;
    }
  }

  function stop(video) {
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
    video.srcObject = null;
  }

  /** Wire a "show preview" checkbox and a "blur" checkbox to a <figure> holding a <video>. */
  window.TonePreview = {
    attach({ toggle, blur, box, video, status }) {
      toggle.addEventListener('change', async () => {
        if (toggle.checked) {
          box.hidden = false;
          if (!(await start(video, status))) { toggle.checked = false; box.hidden = true; }
        } else {
          stop(video);
          box.hidden = true;
        }
      });
      blur.addEventListener('change', () => video.classList.toggle('blurred', blur.checked));
      video.classList.toggle('blurred', blur.checked);
    },
    start: (video, status) => start(video, status),
    stop: (video) => stop(video),
  };
})();

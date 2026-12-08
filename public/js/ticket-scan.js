(() => {
  const form = document.getElementById('ticket-scan');
  if (!form) return;
  const start = form.querySelector('[data-scan-start]');
  const stop = form.querySelector('[data-scan-stop]');
  const status = form.querySelector('[data-scan-status]');
  const video = form.querySelector('video');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let stream;
  let timer;

  function closeCamera() {
    clearInterval(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    video.srcObject = null;
    video.hidden = true;
    stop.hidden = true;
    start.disabled = false;
  }

  start.addEventListener('click', async () => {
    start.disabled = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 } },
      });
      video.srcObject = stream;
      video.hidden = false;
      stop.hidden = false;
      await video.play();
      if (!stream) return;
      status.textContent = 'Đưa mã QR vào khung camera.';
      timer = setInterval(() => {
        if (!video.videoWidth || video.readyState < 2) return;
        const scale = Math.min(1, 720 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = context.getImageData(0, 0, canvas.width, canvas.height);
        const match = window.jsQR(frame.data, canvas.width, canvas.height);
        if (!match || !/^[A-Za-z0-9_-]{32}$/.test(match.data)) return;
        form.elements.token.value = match.data;
        closeCamera();
        form.requestSubmit();
      }, 180);
    } catch {
      closeCamera();
      status.textContent = 'Không mở được camera. Bạn vẫn có thể nhập mã vé.';
    }
  });

  stop.addEventListener('click', () => {
    closeCamera();
    status.textContent = '';
  });
  window.addEventListener('pagehide', closeCamera);
})();

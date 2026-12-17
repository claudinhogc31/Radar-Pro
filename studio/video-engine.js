/* RADAR PRO 2.0 - VIDEO ENGINE */

window.RadarVideoEngine = (() => {

  const WIDTH = 1080;
  const HEIGHT = 1920;
  const FPS = 30;

  function loadImage(source) {

    return new Promise((resolve, reject) => {

      const img = new Image();

      img.crossOrigin = 'anonymous';

      img.onload = () => resolve(img);

      img.onerror = () => reject(
        new Error('Não foi possível carregar a imagem')
      );

      img.src = source;

    });

  }

  function drawImage(ctx, img, progress) {

    const zoom = 1 + progress * 0.12;

    const scale = Math.min(
      WIDTH / img.width,
      HEIGHT * 0.68 / img.height
    ) * zoom;

    const w = img.width * scale;
    const h = img.height * scale;

    const x = (WIDTH - w) / 2;
    const y = (HEIGHT - h) / 2 - 100;

    ctx.drawImage(img, x, y, w, h);

  }

  function wrapText(ctx, text, maxWidth) {

    const words = String(text || '').split(/\s+/);

    const lines = [];

    let line = '';

    words.forEach(word => {

      const test = line
        ? line + ' ' + word
        : word;

      if (
        ctx.measureText(test).width > maxWidth &&
        line
      ) {

        lines.push(line);

        line = word;

      } else {

        line = test;

      }

    });

    if (line) lines.push(line);

    return lines;

  }

  function drawCaption(ctx, text) {

    if (!text) return;

    ctx.font = 'bold 58px Arial';

    ctx.textAlign = 'center';

    ctx.textBaseline = 'middle';

    const lines = wrapText(
      ctx,
      text,
      WIDTH - 160
    ).slice(0, 4);

    const lineHeight = 78;

    const boxHeight =
      lines.length * lineHeight + 60;

    const boxY = HEIGHT - 420;

    ctx.fillStyle = 'rgba(0,0,0,0.85)';

    ctx.fillRect(
      45,
      boxY,
      WIDTH - 90,
      boxHeight
    );

    ctx.fillStyle = '#ffffff';

    lines.forEach((line, index) => {

      ctx.fillText(

        line,

        WIDTH / 2,

        boxY + 65 + index * lineHeight

      );

    });

  }

  function getCaption(scenes, time) {

    if (!Array.isArray(scenes)) return '';

    const scene = scenes.find(item =>

      time >= Number(item.inicio) &&

      time < Number(item.fim)

    );

    return scene?.legenda ||
      scene?.narracao ||
      '';

  }

  function getSupportedFormat() {

    if (typeof MediaRecorder === 'undefined') {

      throw new Error(
        'Este navegador não suporta gravação de vídeo'
      );

    }

    const formats = [

      'video/mp4;codecs=avc1,mp4a.40.2',

      'video/mp4',

      'video/webm;codecs=vp9,opus',

      'video/webm;codecs=vp8,opus',

      'video/webm'

    ];

    const format = formats.find(type =>

      MediaRecorder.isTypeSupported(type)

    );

    if (!format) {

      throw new Error(
        'Nenhum formato de vídeo compatível'
      );

    }

    return format;

  }

  async function generate(options) {

    const {

      imageUrl,

      audioUrl,

      script,

      duration = 15,

      onProgress = () => {}

    } = options;

    const seconds = Math.max(
      5,
      Math.min(15, Number(duration) || 15)
    );

    if (!imageUrl || !audioUrl) {

      throw new Error(
        'Imagem e narração são obrigatórias'
      );

    }

    const mimeType = getSupportedFormat();

    /* COMPATIBILIDADE DE AUDIO */

const AudioContextClass = [

  window.AudioContext,

  window.webkitAudioContext

].find(item => typeof item === 'function');

if (!AudioContextClass) {

  throw new Error(

    'Processamento de áudio indisponível. ' +

    'Versão do motor: 2.0.1 | ' +

    'HTTPS: ' + window.isSecureContext +

    ' | AudioContext: ' +
    typeof window.AudioContext +

    ' | WebkitAudioContext: ' +
    typeof window.webkitAudioContext

  );

}

    const canvas = document.createElement('canvas');

    canvas.width = WIDTH;

    canvas.height = HEIGHT;

    if (!canvas.captureStream) {

      throw new Error(
        'Gravação de imagens indisponível neste navegador'
      );

    }

    const ctx = canvas.getContext('2d');

    const audioContext = new AudioContextClass();

    let stream;
    let recorder;
    let source;
    let animationId;
    let stopTimer;

    try {

      /* INICIALIZACAO DO AUDIO */

if (audioContext.state !== 'running') {

  await audioContext.resume();

}

if (audioContext.state !== 'running') {

  throw new Error(

    'Não foi possível ativar o áudio. ' +

    'Estado: ' + audioContext.state

  );

}

onProgress(5);
      const [img, audioResponse] = await Promise.all([

        loadImage(imageUrl).catch(() =>

  loadImage(
    '/api/image?url=' +
    encodeURIComponent(imageUrl)
  )

),

        fetch(audioUrl)

      ]);

      if (!audioResponse.ok) {

        throw new Error(
          'Não foi possível carregar a narração'
        );

      }

      const audioBuffer =
        await audioContext.decodeAudioData(

          await audioResponse.arrayBuffer()

        );

      if (audioBuffer.duration > seconds + 0.05) {

        throw new Error(

          'A narração possui ' +

          audioBuffer.duration.toFixed(1) +

          ' segundos. Gere uma narração mais curta ' +

          'para o vídeo de ' + seconds + ' segundos.'

        );

      }

      onProgress(15);

      const destination =
        audioContext.createMediaStreamDestination();

      source = audioContext.createBufferSource();

      source.buffer = audioBuffer;

      source.connect(destination);

      stream = canvas.captureStream(FPS);

      destination.stream.getAudioTracks()
        .forEach(track => stream.addTrack(track));

      recorder = new MediaRecorder(stream, {

        mimeType,

        videoBitsPerSecond: 5000000

      });

      const chunks = [];

      const result = new Promise((resolve, reject) => {

        recorder.ondataavailable = event => {

          if (event.data.size > 0) {

            chunks.push(event.data);

          }

        };

        recorder.onerror = () => reject(

          new Error('Falha na gravação do vídeo')

        );

        recorder.onstop = () => {

          const type = recorder.mimeType || mimeType;

          const blob = new Blob(chunks, { type });

          if (!blob.size) {

            reject(new Error('O vídeo gerado está vazio'));

            return;

          }

          resolve({

            blob,

            mimeType: type,

            extension: type.includes('mp4')
              ? 'mp4'
              : 'webm',

            duration: seconds

          });

        };

      });

      function render(time) {

        const progress = Math.min(
          1,
          time / seconds
        );

        const gradient = ctx.createLinearGradient(
          0, 0, WIDTH, HEIGHT
        );

        gradient.addColorStop(0, '#201037');

        gradient.addColorStop(1, '#080810');

        ctx.fillStyle = gradient;

        ctx.fillRect(0, 0, WIDTH, HEIGHT);

        drawImage(ctx, img, progress);

        drawCaption(
          ctx,
          getCaption(script?.cenas, time)
        );

      }

      render(0);

      recorder.start();

      const start = performance.now();

      source.start();

      function animate() {

        const elapsed =
          (performance.now() - start) / 1000;

        if (elapsed >= seconds) return;

        render(elapsed);

        onProgress(

          Math.min(
            99,
            15 + Math.round(elapsed / seconds * 84)
          )

        );

        animationId = requestAnimationFrame(animate);

      }

      animate();

      stopTimer = setTimeout(() => {

        if (recorder.state !== 'inactive') {

          recorder.stop();

        }

      }, seconds * 1000);

      const video = await result;

      onProgress(100);

      return video;

    } finally {

      clearTimeout(stopTimer);

      cancelAnimationFrame(animationId);

      if (
        recorder &&
        recorder.state !== 'inactive'
      ) {

        recorder.stop();

      }

      if (source) {

        try {
          source.stop();
        } catch (error) {}

      }

      if (stream) {

        stream.getTracks().forEach(
          track => track.stop()
        );

      }

      await audioContext.close().catch(() => {});

    }

  }

  return {


  version: '2.0.1',

  generate,

  getSupportedFormat

};

})();
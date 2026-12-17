module.exports = async function handler(req, res) {

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Método não permitido'
    });
  }

  try {

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: 'Chave Gemini não configurada'
      });
    }

    const {
      text,
      voice = 'female'
    } = req.body || {};

    if (
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 1500
    ) {
      return res.status(400).json({
        error: 'Texto inválido para narração'
      });
    }

    const voiceName =
      voice === 'male' ? 'Puck' : 'Kore';

    const model =
      process.env.GEMINI_TTS_MODEL ||
      'gemini-2.5-flash-preview-tts';

    const prompt = `
      Narre o texto abaixo em português brasileiro.

      Estilo de criador de conteúdo da Shopee.

      Orientações:

      - Voz natural e expressiva.
      - Entusiasmo equilibrado.
      - Ritmo comercial e dinâmico.
      - Pronúncia brasileira.
      - Destaque os benefícios do produto.
      - Gancho inicial chamativo.
      - Pausas naturais.
      - Evite parecer uma voz robótica.
      - Finalização convidativa.
      - Não adicione palavras ao roteiro.
      - Não leia estas instruções.

      TEXTO PARA NARRAR:

      ${text.trim()}
    `;

    const response = await fetch(

      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,

      {

        method: 'POST',

        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },

        body: JSON.stringify({

          contents: [
            {
              parts: [
                { text: prompt }
              ]
            }
          ],

          generationConfig: {

            responseModalities: ['AUDIO'],

            speechConfig: {

              voiceConfig: {

                prebuiltVoiceConfig: {
                  voiceName
                }

              }

            }

          }

        }),

        signal: AbortSignal.timeout(55000)

      }

    );

    const data = await response.json();

    if (!response.ok) {

      return res.status(502).json({

        error: 'Erro ao gerar narração',

        details: data.error?.message

      });

    }

    const audioPart = data.candidates?.[0]
      ?.content?.parts?.find(
        part => part.inlineData?.data
      );

    const audio = audioPart?.inlineData?.data;

    if (!audio) {

      return res.status(502).json({
        error: 'A IA não retornou áudio'
      });

    }

    const mimeType =
      audioPart.inlineData.mimeType || '';

    if (!/^audio\/L16(?:;|$)/i.test(mimeType)) {

      return res.status(502).json({
        error: 'Formato de áudio não suportado',
        details: mimeType
      });

    }

    const pcm = Buffer.from(audio, 'base64');

    const rateMatch = mimeType.match(/rate=(\d+)/i);

    const sampleRate = rateMatch
      ? Number(rateMatch[1])
      : 24000;

    if (
      !pcm.length ||
      pcm.length % 2 !== 0 ||
      sampleRate < 8000 ||
      sampleRate > 48000
    ) {

      return res.status(502).json({
        error: 'Dados de áudio inválidos'
      });

    }

    const channels = 1;

    const bitsPerSample = 16;

    const header = Buffer.alloc(44);

    header.write('RIFF', 0);

    header.writeUInt32LE(
      36 + pcm.length, 4
    );

    header.write('WAVE', 8);

    header.write('fmt ', 12);

    header.writeUInt32LE(16, 16);

    header.writeUInt16LE(1, 20);

    header.writeUInt16LE(channels, 22);

    header.writeUInt32LE(sampleRate, 24);

    header.writeUInt32LE(
      sampleRate * channels * bitsPerSample / 8,
      28
    );

    header.writeUInt16LE(
      channels * bitsPerSample / 8,
      32
    );

    header.writeUInt16LE(bitsPerSample, 34);

    header.write('data', 36);

    header.writeUInt32LE(pcm.length, 40);

    const wav = Buffer.concat([
      header,
      pcm
    ]);

    return res.status(200).json({

      success: true,

      voice: voiceName,

      mimeType: 'audio/wav',

      duration: pcm.length / (sampleRate * 2),

      audio: wav.toString('base64')

    });

  } catch (error) {

    return res.status(500).json({
      error: 'Não foi possível gerar a narração'
    });

  }

};
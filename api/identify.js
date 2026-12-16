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

    const { image, mimeType = 'image/jpeg' } = req.body || {};

    if (!image || typeof image !== 'string') {
      return res.status(400).json({
        error: 'Nenhuma imagem válida recebida'
      });
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp'
    ];

    if (!allowedTypes.includes(mimeType)) {
      return res.status(400).json({
        error: 'Formato de imagem não suportado'
      });
    }

    const imageData = image.replace(
      /^data:image\/[^;]+;base64,/,
      ''
    );

    if (imageData.length > 3500000) {
      return res.status(413).json({
        error: 'Imagem muito grande'
      });
    }

    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash';

    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    const prompt = `
      Você é um especialista em identificação
      de produtos para afiliados da Shopee Brasil.

      Analise a imagem enviada e identifique
      o principal produto visível.

      Informe:

      - Nome do produto
      - Categoria
      - Marca, se identificável
      - Modelo, se identificável
      - Cor
      - Características visuais
      - Cinco termos de busca para a Shopee
      - Confiança estimada da identificação

      Não invente marcas ou modelos.
      Use "Não identificado" quando necessário.

      Responda exclusivamente em JSON:

      {
        "produto": "",
        "categoria": "",
        "marca": "",
        "modelo": "",
        "cor": "",
        "caracteristicas": [],
        "buscas": [],
        "confianca": 0
      }

      A confiança deve variar de 0 a 100.
      Escreva em português brasileiro.
    `;

    const response = await fetch(url, {

      method: 'POST',

      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },

      body: JSON.stringify({

        contents: [{
          parts: [
            {
              text: prompt
            },
            {
              inline_data: {
                mime_type: mimeType,
                data: imageData
              }
            }
          ]
        }],

        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }

      })

    });

    const data = await response.json();

    if (!response.ok) {

      return res.status(502).json({
        error: 'Erro na comunicação com Gemini',
        details: data.error?.message || 'Erro desconhecido'
      });

    }

    const text = data.candidates?.[0]
      ?.content?.parts?.[0]?.text;

    if (!text) {
      return res.status(502).json({
        error: 'Gemini não retornou uma identificação'
      });
    }

    const result = JSON.parse(text);

    return res.status(200).json({
      success: true,
      result
    });

  } catch (error) {

    return res.status(500).json({
      error: 'Erro ao identificar produto'
    });

  }

};
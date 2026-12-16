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

    const { image, products } = req.body || {};

    if (
      typeof image !== 'string' ||
      image.length > 3500000 ||
      !Array.isArray(products) ||
      !products.length
    ) {
      return res.status(400).json({
        error: 'Dados inválidos para comparação'
      });
    }

    const selected = products.slice(0, 10);

    const parts = [
      {
        text: `
          Você é especialista em comparação visual
          de produtos de comércio eletrônico.

          A primeira imagem é o produto de referência.

          Compare com os anúncios apresentados depois.

          Considere principalmente:

          - Marca
          - Modelo
          - Embalagem
          - Cor
          - Formato
          - Volume ou tamanho
          - Textos visíveis no rótulo

          Não considere produtos idênticos apenas
          porque pertencem à mesma categoria.

          Se houver diferença de marca, modelo ou
          tamanho, reduza a pontuação.

          Responda exclusivamente em JSON:

          {
            "comparacoes": [
              {
                "id": "0",
                "similaridade": 95,
                "motivo": "Descrição da comparação"
              }
            ]
          }

          A similaridade deve variar de 0 a 100.
          Não invente informações.
          Responda em português brasileiro.
        `
      },
      {
        inline_data: {
          mime_type: 'image/jpeg',
          data: image.replace(
            /^data:image\/[^;]+;base64,/,
            ''
          )
        }
      }
    ];

    const validIds = new Set();

    for (let i = 0; i < selected.length; i++) {

      const product = selected[i];

      try {

        const url = new URL(product.imageUrl);

        const allowed =
          url.hostname === 'shopee.com.br' ||
          url.hostname.endsWith('.shopee.com.br') ||
          url.hostname === 'shopee.com' ||
          url.hostname.endsWith('.shopee.com') ||
          url.hostname === 'shopeemobile.com' ||
          url.hostname.endsWith('.shopeemobile.com');

        if (
          url.protocol !== 'https:' ||
          !allowed ||
          url.username ||
          url.password ||
          url.port
        ) continue;

        const response = await fetch(url.href, {
          redirect: 'error',
          signal: AbortSignal.timeout(8000)
        });

        if (!response.ok) continue;

        const mimeType = (
          response.headers.get('content-type') || ''
        ).split(';')[0].trim();

        if (![
          'image/jpeg',
          'image/png',
          'image/webp'
        ].includes(mimeType)) continue;

        const maxBytes = 1000000;

        const reader = response.body.getReader();

        const chunks = [];
        let total = 0;

        while (true) {

          const { done, value } = await reader.read();

          if (done) break;

          total += value.length;

          if (total > maxBytes) {
            await reader.cancel();
            break;
          }

          chunks.push(Buffer.from(value));

        }

        if (total > maxBytes || total === 0) continue;

        const buffer = Buffer.concat(chunks);

        parts.push({
          text:
            'Anúncio ID: ' + i +
            '\nNome: ' +
            String(product.productName || '').slice(0, 300)
        });

        parts.push({
          inline_data: {
            mime_type: mimeType,
            data: buffer.toString('base64')
          }
        });

        validIds.add(String(i));

      } catch (error) {

        continue;

      }

    }

    if (!validIds.size) {
      return res.status(400).json({
        error: 'Não foi possível carregar as imagens dos anúncios'
      });
    }

    const model =
      process.env.GEMINI_MODEL ||
      'gemini-3.5-flash-lite';

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',

        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },

        body: JSON.stringify({
          contents: [{ parts }],

          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        }),

        signal: AbortSignal.timeout(45000)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(502).json({
        error: 'Erro na comparação Gemini',
        details: data.error?.message
      });
    }

    const text = data.candidates?.[0]
      ?.content?.parts?.[0]?.text;

    if (!text) {
      return res.status(502).json({
        error: 'Nenhuma comparação retornada'
      });
    }

    const result = JSON.parse(text);

    const comparisons = Array.isArray(result.comparacoes)
      ? result.comparacoes
      : [];

    const ranked = comparisons
      .filter(item => validIds.has(String(item.id)))
      .map(item => ({
        id: String(item.id),
        similaridade: Math.max(
          0,
          Math.min(100, Number(item.similaridade) || 0)
        ),
        motivo: String(item.motivo || '')
      }))
      .sort((a, b) =>
        b.similaridade - a.similaridade
      );

    return res.status(200).json({
      success: true,
      comparacoes: ranked
    });

  } catch (error) {

    return res.status(500).json({
      error: 'Erro ao comparar produtos'
    });

  }

};
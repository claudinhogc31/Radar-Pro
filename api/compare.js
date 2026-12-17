module.exports = async function handler(req, res) {

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Método não permitido'
    });
  }

  const startTime = Date.now();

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
      !image.trim() ||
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
          Você é especialista em identificação
          e comparação visual de produtos de
          comércio eletrônico.

          A primeira imagem é o produto de referência.

          Compare individualmente com cada anúncio.

          CRITÉRIOS PRINCIPAIS:

          - Marca
          - Modelo
          - Embalagem
          - Cor
          - Formato
          - Volume ou tamanho
          - Textos visíveis no rótulo
          - Detalhes exclusivos do produto

          PRIORIDADE:

          Encontrar exatamente o mesmo produto.

          Não considere produtos idênticos apenas
          porque pertencem à mesma categoria.

          Se houver diferença de marca, modelo,
          volume ou tamanho, reduza a pontuação.

          CLASSIFICAÇÃO:

          95 a 100:
          Possível produto idêntico, com evidências
          visuais fortes e sem diferenças identificadas.

          80 a 94:
          Produto muito semelhante.

          60 a 79:
          Produto semelhante, mas com diferenças.

          40 a 59:
          Pouca semelhança.

          0 a 39:
          Produto diferente.

          Não invente informações.

          Quando não for possível confirmar algum
          detalhe importante, reduza a confiança.

          Responda exclusivamente em JSON:

          {
            "comparacoes": [
              {
                "id": "0",
                "similaridade": 95,
                "motivo": "Descrição objetiva da comparação"
              }
            ]
          }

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

    /* DOWNLOAD INDIVIDUAL DE IMAGEM */

    async function loadProductImage(product, index) {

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
        ) {
          return null;
        }

        const response = await fetch(url.href, {

          redirect: 'error',

          signal: AbortSignal.timeout(8000)

        });

        if (!response.ok) {
          return null;
        }

        const mimeType = (
          response.headers.get('content-type') || ''
        ).split(';')[0].trim();

        if (![
          'image/jpeg',
          'image/png',
          'image/webp'
        ].includes(mimeType)) {

          await response.body?.cancel();

          return null;

        }

        const maxBytes = 1000000;

        const contentLength = Number(
          response.headers.get('content-length') || 0
        );

        if (contentLength > maxBytes) {

          await response.body?.cancel();

          return null;

        }

        if (!response.body) {
          return null;
        }

        const reader = response.body.getReader();

        const chunks = [];

        let total = 0;

        while (true) {

          const { done, value } = await reader.read();

          if (done) break;

          total += value.length;

          if (total > maxBytes) {

            await reader.cancel();

            return null;

          }

          chunks.push(Buffer.from(value));

        }

        if (total === 0) {
          return null;
        }

        const buffer = Buffer.concat(chunks);

        return {

          id: String(index),

          name: String(
            product.productName || ''
          ).slice(0, 300),

          mimeType,

          image: buffer.toString('base64')

        };

      } catch (error) {

        return null;

      }

    }

    /* DOWNLOAD PARALELO DAS IMAGENS */

    const downloadStart = Date.now();

    const downloadedImages = await Promise.all(

      selected.map((product, index) =>

        loadProductImage(product, index)

      )

    );

    const downloadTime = Date.now() - downloadStart;

    /* ORGANIZAR IMAGENS PARA A IA */

    downloadedImages.forEach(product => {

      if (!product) return;

      parts.push({

        text:
          'Anúncio ID: ' + product.id +
          '\nNome: ' + product.name

      });

      parts.push({

        inline_data: {

          mime_type: product.mimeType,

          data: product.image

        }

      });

      validIds.add(product.id);

    });

    if (!validIds.size) {

      return res.status(400).json({

        error:
          'Não foi possível carregar as imagens dos anúncios'

      });

    }

    /* COMPARACAO COM INTELIGENCIA ARTIFICIAL */

    const model =
      process.env.GEMINI_MODEL ||
      'gemini-3.5-flash-lite';

    const comparisonStart = Date.now();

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

    const comparisonTime = Date.now() - comparisonStart;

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

    const seenIds = new Set();

    const ranked = comparisons

      .filter(item => {

        if (!item) return false;

        const id = String(item.id);

        if (
          !validIds.has(id) ||
          seenIds.has(id)
        ) {
          return false;
        }

        seenIds.add(id);

        return true;

      })

      .map(item => ({

        id: String(item.id),

        similaridade: Math.max(

          0,

          Math.min(
            100,
            Number(item.similaridade) || 0
          )

        ),

        motivo: String(item.motivo || '')

      }))

      .sort((a, b) =>

        b.similaridade - a.similaridade

      );

    return res.status(200).json({

      success: true,

      comparacoes: ranked,

      desempenho: {

        produtosRecebidos: selected.length,

        imagensCarregadas: validIds.size,

        produtosComparados: ranked.length,

        downloadMs: downloadTime,

        comparacaoMs: comparisonTime,

        totalMs: Date.now() - startTime

      }

    });

  } catch (error) {

    return res.status(500).json({

      error: 'Erro ao comparar produtos'

    });

  }

};
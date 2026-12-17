const crypto = require('crypto');

/* CONFIGURACOES DE DESEMPENHO */

const CACHE_TTL = 15 * 60 * 1000;
const MAX_CACHE = 100;
const REQUEST_TIMEOUT = 25000;

const identificationCache = new Map();
const pendingIdentifications = new Map();

/* CACHE DE IDENTIFICACAO */

function getCache(key) {

  const cached = identificationCache.get(key);

  if (!cached) return null;

  if (Date.now() - cached.timestamp > CACHE_TTL) {

    identificationCache.delete(key);

    return null;

  }

  return cached.result;

}

function saveCache(key, result) {

  for (const [cacheKey, value] of identificationCache) {

    if (Date.now() - value.timestamp > CACHE_TTL) {

      identificationCache.delete(cacheKey);

    }

  }

  if (identificationCache.size >= MAX_CACHE) {

    const firstKey =
      identificationCache.keys().next().value;

    identificationCache.delete(firstKey);

  }

  identificationCache.set(key, {

    timestamp: Date.now(),

    result

  });

}

/* IDENTIFICACAO INTELIGENTE */

async function identifyProduct(
  imageData,
  mimeType,
  apiKey,
  model
) {

  const start = Date.now();

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const prompt = `
Você é especialista em identificação visual
de produtos para afiliados da Shopee Brasil.

OBJETIVO:
Encontrar o produto idêntico ao da imagem,
não apenas produtos da mesma categoria.

Analise:

- Nome do produto
- Marca visível
- Modelo
- Cor
- Formato
- Embalagem
- Textos e logotipos
- Tamanho ou capacidade visível
- Características distintivas

Não invente informações.
Use "Não identificado" quando necessário.

Crie cinco termos de pesquisa diferentes,
ordenados do mais específico ao mais amplo:

1. Produto, marca e modelo identificados.
2. Produto e característica distintiva.
3. Produto e marca.
4. Produto e característica principal.
5. Nome genérico do produto.

Use apenas informações identificáveis.
Evite termos repetidos e palavras desnecessárias.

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

Confiança estimada entre 0 e 100.
Responda em português brasileiro.
Seja preciso, direto e conciso.
`;

  const response = await fetch(url, {

    method: 'POST',

    signal: AbortSignal.timeout(REQUEST_TIMEOUT),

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

  console.log('Gemini identificação:', {

    modelo: model,

    tempoMs: Date.now() - start,

    status: response.status

  });

  if (!response.ok) {

    const error = new Error(

      data.error?.message ||
      'Erro na comunicação com Gemini'

    );

    error.code = 'GEMINI_ERROR';

    throw error;

  }

  const text = data.candidates?.[0]
    ?.content?.parts
    ?.filter(part => !part.thought && part.text)
    ?.map(part => part.text)
    ?.join('');

  if (!text) {

    throw new Error(
      'Gemini não retornou uma identificação'
    );

  }

  const result = JSON.parse(text);

  if (

    !result ||

    typeof result.produto !== 'string' ||

    !Array.isArray(result.buscas)

  ) {

    throw new Error(
      'Identificação inválida retornada pelo Gemini'
    );

  }

  /* REMOVER TERMOS DE BUSCA DUPLICADOS */

  const uniqueSearches = new Map();

  result.buscas.forEach(term => {

    if (typeof term !== 'string') return;

    const cleanTerm = term
      .trim()
      .replace(/\s+/g, ' ');

    if (!cleanTerm || cleanTerm.length > 100) return;

    const key = cleanTerm.toLowerCase();

    if (!uniqueSearches.has(key)) {

      uniqueSearches.set(key, cleanTerm);

    }

  });

  result.buscas = Array.from(
    uniqueSearches.values()
  ).slice(0, 5);

  result.confianca = Math.max(

    0,

    Math.min(

      100,

      Number(result.confianca) || 0

    )

  );

  return result;

}

/* API PRINCIPAL */

module.exports = async function handler(req, res) {

  const start = Date.now();

  res.setHeader('Cache-Control', 'no-store');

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

      image,

      mimeType = 'image/jpeg'

    } = req.body || {};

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

    if (!imageData || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageData)) {

      return res.status(400).json({

        error: 'Imagem inválida'

      });

    }

    const model =

      process.env.GEMINI_MODEL ||

      'gemini-3.5-flash-lite';

    const cacheKey = crypto

      .createHash('sha256')

      .update(model + ':' + mimeType + ':' + imageData)

      .digest('hex');

    /* VERIFICAR CACHE */

    const cached = getCache(cacheKey);

    if (cached) {

      return res.status(200).json({

        success: true,

        result: cached,

        desempenho: {

          origem: 'cache',

          tempoMs: Date.now() - start

        }

      });

    }

    /* EVITAR IDENTIFICACOES DUPLICADAS */

    let pending = pendingIdentifications.get(cacheKey);

    const reused = Boolean(pending);

    if (!pending) {

      pending = identifyProduct(

        imageData,

        mimeType,

        apiKey,

        model

      )

        .then(result => {

          saveCache(cacheKey, result);

          return result;

        })

        .finally(() => {

          pendingIdentifications.delete(cacheKey);

        });

      pendingIdentifications.set(cacheKey, pending);

    }

    const result = await pending;

    return res.status(200).json({

      success: true,

      result,

      desempenho: {

        origem: reused

          ? 'consulta compartilhada'

          : 'gemini',

        tempoMs: Date.now() - start

      }

    });

  } catch (error) {

    const timeout =

      error.name === 'TimeoutError' ||

      error.name === 'AbortError';

    console.error('Gemini identificação:', {

      tipo: error.name,

      codigo: error.code,

      tempoMs: Date.now() - start

    });

    return res.status(timeout ? 504 : 502).json({

      success: false,

      error: timeout

        ? 'A identificação demorou demais. Tente novamente.'

        : 'Erro ao identificar produto',

      details: timeout

        ? 'Tempo limite de identificação atingido'

        : error.message,

      desempenho: {

        tempoMs: Date.now() - start

      }

    });

  }

};
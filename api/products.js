const crypto = require("crypto");

const SHOPEE_URL =
  "https://open-api.affiliate.shopee.com.br/graphql";

/* CONFIGURACOES DE DESEMPENHO */

const CACHE_TTL = 5 * 60 * 1000;
const MAX_CACHE = 100;
const REQUEST_TIMEOUT = 8000;

const searchCache = new Map();
const pendingSearches = new Map();

const query = `
  query ProductOffer(
    $keyword: String,
    $listType: Int,
    $sortType: Int,
    $page: Int,
    $limit: Int
  ) {
    productOfferV2(
      keyword: $keyword,
      listType: $listType,
      sortType: $sortType,
      page: $page,
      limit: $limit
    ) {
      nodes {
        itemId
        productName
        imageUrl
        priceMin
        priceMax
        commissionRate
        commission
        sales
        ratingStar
        shopName
        offerLink
        productLink
      }
      pageInfo {
        page
        limit
        hasNextPage
      }
    }
  }
`;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getCache(key) {

  const cached = searchCache.get(key);

  if (!cached) return null;

  if (Date.now() - cached.timestamp > CACHE_TTL) {

    searchCache.delete(key);

    return null;

  }

  return cached.data;

}

function saveCache(key, data) {

  for (const [cacheKey, value] of searchCache) {

    if (Date.now() - value.timestamp > CACHE_TTL) {

      searchCache.delete(cacheKey);

    }

  }

  if (searchCache.size >= MAX_CACHE) {

    const firstKey = searchCache.keys().next().value;

    searchCache.delete(firstKey);

  }

  searchCache.set(key, {

    timestamp: Date.now(),

    data

  });

}

async function searchShopee(keyword, appId, secret) {

  const variables = {

    keyword,

    listType: 1,

    sortType: 5,

    page: 1,

    limit: 10

  };

  const payload = JSON.stringify({

    query,

    variables

  });

  for (let attempt = 1; attempt <= 2; attempt++) {

    const start = Date.now();

    const timestamp = Math.floor(Date.now() / 1000);

    const signature = crypto
      .createHash("sha256")
      .update(appId + timestamp + payload + secret)
      .digest("hex");

    const authorization =
      `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;

    try {

      const response = await fetch(SHOPEE_URL, {

        method: "POST",

        headers: {

          "Content-Type": "application/json",

          "Authorization": authorization

        },

        body: payload,

        signal: AbortSignal.timeout(REQUEST_TIMEOUT)

      });

      const data = await response.json();

      const errors = Array.isArray(data.errors)
        ? data.errors
        : [];

      const systemError = errors.some(error =>

        String(error.message || "").includes("10000")

      );

      console.log("Shopee desempenho:", {

        keyword,

        tentativa: attempt,

        tempoMs: Date.now() - start,

        status: response.status,

        erro10000: systemError

      });

      if (!response.ok || errors.length) {

        const temporaryError =

          systemError ||

          [502, 503, 504].includes(response.status);

        if (temporaryError && attempt === 1) {

          await sleep(1000);

          continue;

        }

        const error = new Error(

          systemError

            ? "A Shopee retornou um erro interno (10000). Tente novamente mais tarde."

            : "A Shopee não conseguiu processar a consulta."

        );

        error.code = systemError
          ? "SHOPEE_10000"
          : "SHOPEE_ERROR";

        throw error;

      }

      const offer = data.data?.productOfferV2;

      if (!offer || !Array.isArray(offer.nodes)) {

        throw new Error(
          "Resposta inválida da Shopee."
        );

      }

      return {

        success: true,

        products: offer.nodes,

        pageInfo: offer.pageInfo

      };

    } catch (error) {

      console.error("Shopee consulta:", {

        tentativa: attempt,

        tempoMs: Date.now() - start,

        mensagem: error.message

      });

      throw error;

    }

  }

  throw new Error("Consulta Shopee indisponível.");

}

module.exports = async (req, res) => {

  const start = Date.now();

  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {

    return res.status(405).json({

      error: "Método não permitido"

    });

  }

  const appId = process.env.SHOPEE_APP_ID;

  const secret = process.env.SHOPEE_APP_SECRET;

  if (!appId || !secret) {

    return res.status(500).json({

      error: "Credenciais da Shopee não configuradas."

    });

  }

  const keyword = String(req.query.keyword || "")

    .trim()

    .replace(/\s+/g, " ");

  if (!keyword || keyword.length > 100) {

    return res.status(400).json({

      error: "Informe uma palavra-chave válida."

    });

  }

  const cacheKey = keyword.toLowerCase();

  try {

    /* CONSULTA EM CACHE */

    const cached = getCache(cacheKey);

    if (cached) {

      return res.status(200).json({

        ...cached,

        desempenho: {

          origem: "cache",

          tempoMs: Date.now() - start

        }

      });

    }

    /* EVITAR CONSULTAS IGUAIS SIMULTANEAS */

    let pending = pendingSearches.get(cacheKey);

    const reused = Boolean(pending);

    if (!pending) {

      pending = searchShopee(keyword, appId, secret)

        .then(data => {

          saveCache(cacheKey, data);

          return data;

        })

        .finally(() => {

          pendingSearches.delete(cacheKey);

        });

      pendingSearches.set(cacheKey, pending);

    }

    const data = await pending;

    return res.status(200).json({

      ...data,

      desempenho: {

        origem: reused
          ? "consulta compartilhada"
          : "shopee",

        tempoMs: Date.now() - start

      }

    });

  } catch (error) {

    const timeout =

      error.name === "TimeoutError" ||

      error.name === "AbortError";

    return res.status(timeout ? 504 : 502).json({

      success: false,

      error: timeout

        ? "A Shopee demorou para responder. Tente novamente."

        : error.code === "SHOPEE_10000"

          ? error.message

          : "Falha na comunicação com a Shopee.",

      code: timeout

        ? "SHOPEE_TIMEOUT"

        : error.code || "SHOPEE_ERROR",

      desempenho: {

        tempoMs: Date.now() - start

      }

    });

  }

};
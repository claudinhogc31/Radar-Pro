
const crypto = require("crypto");

const SHOPEE_URL =
  "https://open-api.affiliate.shopee.com.br/graphql";

module.exports = async (req, res) => {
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

  const keyword = String(req.query.keyword || "").trim();

  if (!keyword || keyword.length > 100) {
    return res.status(400).json({
      error: "Informe uma palavra-chave válida."
    });
  }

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

  const variables = {
    keyword,
    listType: 1,
    sortType: 5,
    page: 1,
    limit: 10
  };
  };

  const payload = JSON.stringify({
    query,
    variables
  });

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
      body: payload
    });

    const data = await response.json();

    if (!response.ok || data.errors) {
      console.error("Shopee API error:", data.errors || response.status);

      return res.status(502).json({
        error: "A Shopee não conseguiu processar a consulta.",
        details: data.errors || null
      });
    }

    return res.status(200).json({
      success: true,
      products: data.data.productOfferV2.nodes,
      pageInfo: data.data.productOfferV2.pageInfo
    });

  } catch (error) {
    console.error("Shopee request failed:", error);

    return res.status(502).json({
      error: "Falha na comunicação com a Shopee."
    });
  }
};

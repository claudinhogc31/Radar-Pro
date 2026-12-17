/* RADAR PRO - CARREGAMENTO SEGURO DE IMAGENS */

module.exports = async function handler(req, res) {

  if (req.method !== 'GET') {

    return res.status(405).json({
      error: 'Método não permitido'
    });

  }

  try {

    const source = req.query.url;

    if (
      typeof source !== 'string' ||
      source.length > 3000
    ) {

      return res.status(400).json({
        error: 'Endereço de imagem inválido'
      });

    }

    let url;

    try {

      url = new URL(source);

    } catch (error) {

      return res.status(400).json({
        error: 'Endereço de imagem inválido'
      });

    }

    const allowedDomains = [

      'shopee.com.br',

      'shopee.com',

      'shopeemobile.com'

    ];

    const allowed = allowedDomains.some(domain =>

      url.hostname === domain ||

      url.hostname.endsWith('.' + domain)

    );

    if (
      url.protocol !== 'https:' ||
      !allowed ||
      url.username ||
      url.password ||
      url.port
    ) {

      return res.status(403).json({
        error: 'Origem de imagem não autorizada'
      });

    }

    const response = await fetch(url.href, {

      redirect: 'error',

      signal: AbortSignal.timeout(10000)

    });

    if (!response.ok) {

      return res.status(502).json({
        error: 'Não foi possível carregar a imagem'
      });

    }

    const mimeType = (
      response.headers.get('content-type') || ''
    ).split(';')[0].trim();

    const allowedTypes = [

      'image/jpeg',

      'image/png',

      'image/webp'

    ];

    if (!allowedTypes.includes(mimeType)) {

      await response.body?.cancel();

      return res.status(415).json({
        error: 'Formato de imagem não suportado'
      });

    }

    const maxBytes = 2000000;

    const contentLength = Number(
      response.headers.get('content-length') || 0
    );

    if (contentLength > maxBytes) {

      await response.body?.cancel();

      return res.status(413).json({
        error: 'Imagem muito grande'
      });

    }

    if (!response.body) {

      return res.status(502).json({
        error: 'Imagem indisponível'
      });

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

        return res.status(413).json({
          error: 'Imagem muito grande'
        });

      }

      chunks.push(Buffer.from(value));

    }

    if (!total) {

      return res.status(502).json({
        error: 'Imagem vazia'
      });

    }

    const buffer = Buffer.concat(chunks);

    res.setHeader('Content-Type', mimeType);

    res.setHeader(
      'X-Content-Type-Options',
      'nosniff'
    );

    res.setHeader(
      'Cache-Control',
      'private, max-age=3600'
    );

    return res.status(200).send(buffer);

  } catch (error) {

    return res.status(502).json({
      error: 'Falha ao carregar imagem do produto'
    });

  }

};
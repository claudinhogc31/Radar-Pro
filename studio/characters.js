/* RADAR PRO 2.0 - BIBLIOTECA DE PERSONAGENS */

window.RadarCharacters = (() => {

  const characters = [

    {
      id: 'camila',
      nome: 'Camila',
      genero: 'feminino',
      idade: 26,
      especialidade: 'Achadinhos e variedades',
      aparencia: 'Cabelos castanhos longos, olhos castanhos, aparência natural',
      personalidade: 'Comunicativa, espontânea e simpática',
      estilo: 'Influenciadora brasileira casual',
      voz: 'female',
      cenario: 'Sala de estar moderna'
    },

    {
      id: 'juliana',
      nome: 'Juliana',
      genero: 'feminino',
      idade: 29,
      especialidade: 'Beleza e cosméticos',
      aparencia: 'Cabelos pretos ondulados, pele morena, maquiagem leve',
      personalidade: 'Carismática e cuidadosa',
      estilo: 'Criadora de conteúdo de beleza',
      voz: 'female',
      cenario: 'Penteadeira iluminada'
    },

    {
      id: 'mariana',
      nome: 'Mariana',
      genero: 'feminino',
      idade: 24,
      especialidade: 'Moda feminina',
      aparencia: 'Cabelos loiros ondulados, aparência casual',
      personalidade: 'Animada e descontraída',
      estilo: 'Influenciadora de moda',
      voz: 'female',
      cenario: 'Closet moderno'
    },

    {
      id: 'ana',
      nome: 'Ana',
      genero: 'feminino',
      idade: 38,
      especialidade: 'Casa e organização',
      aparencia: 'Cabelos castanhos médios, aparência natural',
      personalidade: 'Prática, acolhedora e objetiva',
      estilo: 'Criadora de conteúdo doméstico',
      voz: 'female',
      cenario: 'Casa aconchegante'
    },

    {
      id: 'patricia',
      nome: 'Patrícia',
      genero: 'feminino',
      idade: 35,
      especialidade: 'Cozinha e utensílios',
      aparencia: 'Cabelos escuros cacheados, sorriso natural',
      personalidade: 'Alegre e didática',
      estilo: 'Criadora de conteúdo culinário',
      voz: 'female',
      cenario: 'Cozinha moderna'
    },

    {
      id: 'beatriz',
      nome: 'Beatriz',
      genero: 'feminino',
      idade: 27,
      especialidade: 'Fitness e bem-estar',
      aparencia: 'Cabelos presos, aparência esportiva',
      personalidade: 'Energética e motivadora',
      estilo: 'Influenciadora fitness',
      voz: 'female',
      cenario: 'Academia'
    },

    {
      id: 'helena',
      nome: 'Helena',
      genero: 'feminino',
      idade: 46,
      especialidade: 'Decoração',
      aparencia: 'Cabelos castanhos com mechas grisalhas',
      personalidade: 'Tranquila e elegante',
      estilo: 'Criadora de conteúdo de decoração',
      voz: 'female',
      cenario: 'Sala decorada'
    },

    {
      id: 'rafael',
      nome: 'Rafael',
      genero: 'masculino',
      idade: 28,
      especialidade: 'Tecnologia e eletrônicos',
      aparencia: 'Cabelos escuros curtos, barba leve',
      personalidade: 'Curioso, comunicativo e objetivo',
      estilo: 'Influenciador de tecnologia',
      voz: 'male',
      cenario: 'Escritório tecnológico'
    },

    {
      id: 'lucas',
      nome: 'Lucas',
      genero: 'masculino',
      idade: 25,
      especialidade: 'Moda masculina',
      aparencia: 'Cabelos castanhos curtos, visual moderno',
      personalidade: 'Descontraído e espontâneo',
      estilo: 'Criador de conteúdo lifestyle',
      voz: 'male',
      cenario: 'Quarto moderno'
    },

    {
      id: 'marcos',
      nome: 'Marcos',
      genero: 'masculino',
      idade: 42,
      especialidade: 'Ferramentas e utilidades',
      aparencia: 'Cabelos curtos, barba aparada',
      personalidade: 'Prático, direto e simpático',
      estilo: 'Criador de demonstrações de produtos',
      voz: 'male',
      cenario: 'Oficina organizada'
    }

  ];

  function getAll() {

    return characters.map(character => ({
      ...character
    }));

  }

  function getById(id) {

    const character = characters.find(
      item => item.id === id
    );

    return character ? { ...character } : null;

  }

  function getByGender(gender) {

    return getAll().filter(
      item => item.genero === gender
    );

  }

  function getRandom(gender = 'all') {

    const available = gender === 'all'
      ? getAll()
      : getByGender(gender);

    if (!available.length) return null;

    return available[
      Math.floor(Math.random() * available.length)
    ];

  }

  return {

    version: '1.0.0',

    getAll,

    getById,

    getByGender,

    getRandom

  };

})();
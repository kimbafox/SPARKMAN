const special = (name, type, amount = 0) => ({name, type, amount});
const groups = ['Pueblos originarios', 'Caminos andinos', 'Ciudades coloniales', 'Rutas marítimas', 'Movimientos emancipadores', 'Independencias', 'Ciudades republicanas', 'Capitales históricas'];
const city = (name, country, group, price, history) => ({name, country, group, price, history, era:groups[group], type:'city'});
const landmark = (name, country, group, price, history) => ({...city(name, country, group, price, history),era:'Patrimonio latinoamericano'});
const hub = (name, country) => ({name, country, group:8, price:200, type:'hub'});
const service = name => ({name, group:9, price:150, type:'service'});
const start = special('Inicio de ruta','start');
const jail = special('Retén','jail');
const rest = special('Plaza Mayor','rest');
const arrest = special('Al retén','arrest');
const news = special('Crónica local','news');
const fund = special('Fondo comunal','fund');
const classic = [
 start,
 city('Tiwanaku','Bolivia',0,60,'Centro político y espiritual de la cultura tiwanaku, cerca del lago Titicaca.'),
 fund,
 city('San Agustín','Colombia',0,60,'Su paisaje arqueológico conserva esculturas y monumentos funerarios prehispánicos.'),
 special('Impuesto municipal','tax',150),
 hub('El Alto','Bolivia'),
 city('Putre','Chile',1,100,'En su entorno se conservan tramos del sistema vial andino.'),
 news,
 city('Humahuaca','Argentina',1,100,'La quebrada fue un corredor de intercambio y forma parte de la antigua ruta inca.'),
 city('Cusco','Perú',1,120,'Fue la capital del Imperio inca y punto de partida de caminos hacia distintas regiones andinas.'),
 jail,
 city('Santa Fe de Antioquia','Colombia',2,140,'Su centro histórico conserva arquitectura del periodo colonial.'),
 service('Energía de los Andes'),
 city('Córdoba','Argentina',2,140,'La Manzana Jesuítica reúne edificios históricos vinculados con la educación colonial.'),
 city('Potosí','Bolivia',2,160,'El Cerro Rico impulsó un gran centro minero colonial, sostenido en parte por trabajo indígena forzado.'),
 hub('El Dorado','Colombia'),
 city('Santa Marta','Colombia',3,180,'Su puerto conecta la costa caribeña con el interior de la región.'),
 fund,
 city('Cartagena','Colombia',3,180,'Sus fortificaciones protegían un puerto estratégico del Caribe colonial.'),
 city('Valparaíso','Chile',3,200,'Su puerto fue una escala importante de las rutas marítimas del Pacífico.'),
 rest,
 city('La Paz','Bolivia',4,220,'La revolución de julio de 1809 fue un episodio temprano de la emancipación en el Alto Perú.'),
 news,
 city('Mendoza','Argentina',4,220,'Fue la base desde la que se preparó el Ejército de los Andes.'),
 city('Tunja','Colombia',4,240,'En sus cercanías se libró la batalla de Boyacá durante la campaña de 1819.'),
 hub('Santiago','Chile'),
 city('Tucumán','Argentina',5,260,'El Congreso reunido aquí declaró la independencia en 1816.'),
 city('Maipú','Chile',5,260,'La batalla de Maipú, en 1818, consolidó la independencia chilena.'),
 service('Agua del Altiplano'),
 city('Sucre','Bolivia',5,280,'En la entonces Chuquisaca se proclamó la independencia boliviana en 1825.'),
 arrest,
 city('Rosario','Argentina',6,300,'El Monumento Nacional a la Bandera recuerda el primer izamiento de la bandera argentina.'),
 city('Antofagasta','Chile',6,300,'Su puerto estuvo ligado a la industria salitrera del norte.'),
 fund,
 city('Medellín','Colombia',6,320,'La industria textil fue central en su desarrollo urbano durante el siglo XX.'),
 hub('Ezeiza','Argentina'),
 news,
 city('Bogotá','Colombia',7,350,'Fue capital de la Gran Colombia y es capital de Colombia.'),
 special('Impuesto patrimonial','tax',100),
 city('Buenos Aires','Argentina',7,400,'Fue capital del Virreinato del Río de la Plata y escenario de la Revolución de Mayo.'),
];
const wonders = [
 start, landmark('Tiwanaku','Bolivia',0,100,classic[1].history),
 news, jail,
 landmark('Humahuaca','Argentina',1,130,classic[8].history),
 landmark('Cartagena amurallada','Colombia',2,160,classic[18].history),
 rest,
 landmark('Rapa Nui','Chile',3,190,'Sus moáis dan testimonio de la cultura ancestral rapanui.'),
 landmark('Machu Picchu','Perú',4,220,'Santuario inca construido en un entorno montañoso andino.'),
 arrest,
 landmark('Chichén Itzá','México',5,260,'Ciudad maya de la península de Yucatán.'),
 landmark('Cerro Rico','Bolivia',6,300,classic[14].history),
];
module.exports = {classic,wonders};

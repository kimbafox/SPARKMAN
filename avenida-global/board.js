const special = (name, type, amount = 0) => ({name, type, amount});
const city = (name, group, price) => ({name, group, price, type:'city'});
const hub = name => ({name, group:8, price:200, type:'hub'});
const service = name => ({name, group:9, price:150, type:'service'});
const start = special('Salida','start');
const jail = special('Retén','jail');
const rest = special('Plaza Mayor','rest');
const arrest = special('Al retén','arrest');
const news = special('Noticias','news');
const fund = special('Fondo vecinal','fund');
const classic = [
 start,city('Tarija',0,60),fund,city('Sucre',0,60),special('Impuesto municipal','tax',150),hub('Aeropuerto Andino'),
 city('Cuenca',1,100),news,city('Arequipa',1,100),city('Valparaíso',1,120),jail,
 city('Córdoba',2,140),service('Red eléctrica'),city('Rosario',2,140),city('Montevideo',2,160),hub('Aeropuerto Austral'),
 city('Recife',3,180),fund,city('Belém',3,180),city('Fortaleza',3,200),rest,
 city('Oaxaca',4,220),news,city('Mérida',4,220),city('Puebla',4,240),hub('Aeropuerto del Caribe'),
 city('Porto',5,260),city('Braga',5,260),service('Red de agua'),city('Lisboa',5,280),arrest,
 city('Sevilla',6,300),city('Granada',6,300),fund,city('Bilbao',6,320),hub('Aeropuerto Atlántico'),
 news,city('Osaka',7,350),special('Impuesto de lujo','tax',100),city('Kioto',7,400)
];
const wonders = [start,city('Petra',0,100),news,city('Taj Mahal',1,130),jail,city('Coliseo',2,160),rest,
 city('Chichén Itzá',3,190),city('Machu Picchu',4,220),arrest,city('Cristo Redentor',5,260),city('Gran Muralla',6,300)];
module.exports = {classic,wonders};

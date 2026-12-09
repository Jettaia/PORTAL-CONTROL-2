import {targetGuard} from '../pilot-local/build-schema.mjs';

export async function ageReleaseFixture(db,...ids){
 const fixtures=ids.map(id=>{
  if(!/^[1-9]\d*$/.test(String(id)))throw Error('Identificador de contratação de teste inválido');
  return String(BigInt(id));
 });
 if(!fixtures.length)throw Error('Informe uma contratação de teste');
 await db.query(`IF DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR NOT (${targetGuard}) THROW 55900,N'Apenas banco descartável de testes',1;
  UPDATE Operacao.Contratacao SET CriadoEmUtc=DATEADD(hour,-5,SYSUTCDATETIME()) WHERE ContratacaoId IN(${fixtures.join(',')});`);
}

IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55991,N'Comentários de prestador exigem transação externa',1;

IF OBJECT_ID(N'Cadastro.PrestadorComentario',N'U') IS NULL
 CREATE TABLE Cadastro.PrestadorComentario(
  PrestadorId bigint NOT NULL CONSTRAINT PK_PrestadorComentario PRIMARY KEY
   CONSTRAINT FK_PrestadorComentario_Prestador REFERENCES Cadastro.Prestador(PrestadorId),
  Tipo varchar(8) NOT NULL CONSTRAINT CK_PrestadorComentario_Tipo CHECK(Tipo COLLATE Latin1_General_100_BIN2 IN('POSITIVO','NEGATIVO')),
  Texto nvarchar(500) NOT NULL CONSTRAINT CK_PrestadorComentario_Texto CHECK(LEN(LTRIM(RTRIM(Texto)))>0),
  Versao rowversion NOT NULL
 );
GO

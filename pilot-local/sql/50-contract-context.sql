IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55984,N'Contexto da contratação exige transação externa',1;

IF OBJECT_ID(N'Operacao.ContratacaoContexto',N'U') IS NULL
 CREATE TABLE Operacao.ContratacaoContexto(
  ContratacaoId bigint CONSTRAINT PK_ContratacaoContexto PRIMARY KEY
   REFERENCES Operacao.Contratacao(ContratacaoId) ON DELETE CASCADE,
  ClienteId bigint NULL REFERENCES Cadastro.Cliente(ClienteId),
  Observacao nvarchar(800) NULL,
  CONSTRAINT CK_ContratacaoContexto_Preenchido CHECK(ClienteId IS NOT NULL OR Observacao IS NOT NULL)
 );
GO

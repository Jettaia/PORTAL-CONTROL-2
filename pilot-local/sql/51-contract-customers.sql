IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55985,N'Clientes da contratação exigem transação externa',1;

IF OBJECT_ID(N'Operacao.ContratacaoCliente',N'U') IS NULL
 CREATE TABLE Operacao.ContratacaoCliente(
  ContratacaoId bigint NOT NULL REFERENCES Operacao.Contratacao(ContratacaoId) ON DELETE CASCADE,
  ClienteId bigint NOT NULL REFERENCES Cadastro.Cliente(ClienteId),
  CONSTRAINT PK_ContratacaoCliente PRIMARY KEY(ContratacaoId,ClienteId)
 );
GO
INSERT Operacao.ContratacaoCliente(ContratacaoId,ClienteId)
 SELECT x.ContratacaoId,x.ClienteId FROM Operacao.ContratacaoContexto x
 WHERE x.ClienteId IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM Operacao.ContratacaoCliente cc WHERE cc.ContratacaoId=x.ContratacaoId AND cc.ClienteId=x.ClienteId
 );
GO

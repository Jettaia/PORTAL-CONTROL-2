IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55983,N'Cadastro de clientes exige transação externa',1;

IF OBJECT_ID(N'Cadastro.Cliente',N'U') IS NULL
 CREATE TABLE Cadastro.Cliente(
  ClienteId bigint IDENTITY CONSTRAINT PK_Cliente PRIMARY KEY,
  Nome nvarchar(150) COLLATE Latin1_General_100_CI_AS NOT NULL CONSTRAINT UQ_Cliente_Nome UNIQUE,
  CONSTRAINT CK_Cliente_Nome CHECK(LEN(LTRIM(RTRIM(Nome))) > 0)
 );

IF OBJECT_ID(N'Cadastro.ClienteDeposito',N'U') IS NULL
BEGIN
 CREATE TABLE Cadastro.ClienteDeposito(
  DepositoId bigint NOT NULL REFERENCES Cadastro.Deposito(DepositoId),
  ClienteId bigint NOT NULL REFERENCES Cadastro.Cliente(ClienteId),
  Ativo bit NOT NULL,
  CONSTRAINT PK_ClienteDeposito PRIMARY KEY(DepositoId,ClienteId)
 );
 CREATE INDEX IX_ClienteDeposito_Cliente ON Cadastro.ClienteDeposito(ClienteId,DepositoId) INCLUDE(Ativo);
END;
GO

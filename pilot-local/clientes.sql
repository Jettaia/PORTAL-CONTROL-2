/*PILOT_GUARD*/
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

/*PILOT_GUARD*/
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

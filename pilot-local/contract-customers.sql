/*PILOT_GUARD*/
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

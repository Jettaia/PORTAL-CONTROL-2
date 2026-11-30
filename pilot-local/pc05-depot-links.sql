-- One revocable pointing link per depot. Only the verifier is persisted.
/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55917,N'Links de apontamento exigem transacao externa',1;
IF OBJECT_ID('Operacao.LinkApontamentoPC05','U') IS NULL
BEGIN
 CREATE TABLE Operacao.LinkApontamentoPC05(
  DepositoId bigint NOT NULL CONSTRAINT PK_PC05_LinkApontamento PRIMARY KEY,
  EmissorId bigint NOT NULL,
  ChaveHash char(64) NULL,
  Falhas tinyint NOT NULL CONSTRAINT DF_PC05_LinkFalhas DEFAULT 0,
  JanelaFalhasEmUtc datetime2(3) NULL,
  CONSTRAINT FK_PC05_LinkDeposito FOREIGN KEY(DepositoId) REFERENCES Cadastro.Deposito(DepositoId),
  CONSTRAINT FK_PC05_LinkEmissor FOREIGN KEY(EmissorId) REFERENCES Seguranca.Usuario(UsuarioId),
  CONSTRAINT CK_PC05_LinkFalhas CHECK(Falhas BETWEEN 0 AND 10)
 );
 CREATE UNIQUE INDEX UX_PC05_LinkChave ON Operacao.LinkApontamentoPC05(ChaveHash) WHERE ChaveHash IS NOT NULL;
END;
GO

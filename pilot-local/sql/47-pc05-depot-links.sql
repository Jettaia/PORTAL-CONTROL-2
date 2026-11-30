-- One revocable pointing link per depot. Only the verifier is persisted.
IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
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

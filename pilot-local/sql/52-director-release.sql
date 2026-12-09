IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55985,N'Liberação antecipada exige transação externa',1;
IF NOT EXISTS(SELECT 1 FROM Seguranca.PerfilAcesso WHERE Codigo='PC01_DIRETOR')
 INSERT Seguranca.PerfilAcesso(Codigo,Nome,Sistema,Ativo) VALUES('PC01_DIRETOR',N'Portal Control - DIRETOR',1,1);

IF OBJECT_ID('Operacao.ContratacaoLiberacaoAntecipada','U') IS NULL BEGIN
 CREATE TABLE Operacao.ContratacaoLiberacaoAntecipada(
  SolicitacaoId bigint IDENTITY PRIMARY KEY,
  ContratacaoId bigint NOT NULL REFERENCES Operacao.Contratacao(ContratacaoId) ON DELETE CASCADE,
  VersaoContratacao int NOT NULL CHECK(VersaoContratacao>0),
  SolicitanteId bigint NOT NULL REFERENCES Seguranca.Usuario(UsuarioId),
  Motivo nvarchar(800) NOT NULL,
  Status varchar(8) NOT NULL DEFAULT 'PENDENTE' CHECK(Status IN('PENDENTE','APROVADA','NEGADA')),
  CriadoEmUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  DecididoPor bigint NULL REFERENCES Seguranca.Usuario(UsuarioId),
  DecididoEmUtc datetime2(3) NULL,
  CONSTRAINT CK_LiberacaoAntecipadaDecisao CHECK(
   (Status='PENDENTE' AND DecididoPor IS NULL AND DecididoEmUtc IS NULL) OR
   (Status IN('APROVADA','NEGADA') AND DecididoPor IS NOT NULL AND DecididoEmUtc IS NOT NULL))
 );
 CREATE UNIQUE INDEX UX_LiberacaoAntecipadaPendente ON Operacao.ContratacaoLiberacaoAntecipada(ContratacaoId,VersaoContratacao) WHERE Status='PENDENTE';
 CREATE INDEX IX_LiberacaoAntecipadaContratacao ON Operacao.ContratacaoLiberacaoAntecipada(ContratacaoId,SolicitacaoId DESC);
END;

IF OBJECT_ID('Seguranca.NotificacaoLiberacaoLeitura','U') IS NULL
 CREATE TABLE Seguranca.NotificacaoLiberacaoLeitura(
  UsuarioId bigint NOT NULL REFERENCES Seguranca.Usuario(UsuarioId),
  SolicitacaoId bigint NOT NULL REFERENCES Operacao.ContratacaoLiberacaoAntecipada(SolicitacaoId) ON DELETE CASCADE,
  LidaEmUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY(UsuarioId,SolicitacaoId)
 );
GO

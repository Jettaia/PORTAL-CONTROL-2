IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55986,N'Resultado de liberação antecipada exige transação externa',1;
IF OBJECT_ID('Seguranca.NotificacaoLiberacaoResultadoLeitura','U') IS NULL
 CREATE TABLE Seguranca.NotificacaoLiberacaoResultadoLeitura(
  UsuarioId bigint NOT NULL REFERENCES Seguranca.Usuario(UsuarioId),
  SolicitacaoId bigint NOT NULL REFERENCES Operacao.ContratacaoLiberacaoAntecipada(SolicitacaoId) ON DELETE CASCADE,
  LidaEmUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY(UsuarioId,SolicitacaoId)
 );
GO

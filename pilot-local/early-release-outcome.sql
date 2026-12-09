/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55986,N'Resultado de liberação antecipada exige transação externa',1;
IF OBJECT_ID('Seguranca.NotificacaoLiberacaoResultadoLeitura','U') IS NULL
 CREATE TABLE Seguranca.NotificacaoLiberacaoResultadoLeitura(
  UsuarioId bigint NOT NULL REFERENCES Seguranca.Usuario(UsuarioId),
  SolicitacaoId bigint NOT NULL REFERENCES Operacao.ContratacaoLiberacaoAntecipada(SolicitacaoId) ON DELETE CASCADE,
  LidaEmUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  PRIMARY KEY(UsuarioId,SolicitacaoId)
 );
GO

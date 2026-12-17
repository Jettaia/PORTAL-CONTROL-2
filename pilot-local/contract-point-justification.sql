/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55990,N'Justificativa de ponto exige transação externa',1;

DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource='JettaControl.PC04',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
IF @lock<0 THROW 55990,N'Contratações ocupadas',1;

IF OBJECT_ID(N'Operacao.CK_PC04_PlanejamentoEvento',N'C') IS NOT NULL
 ALTER TABLE Operacao.ContratacaoEvento DROP CONSTRAINT CK_PC04_PlanejamentoEvento;
IF OBJECT_ID(N'Operacao.CK_PC04_PontoEvento',N'C') IS NOT NULL
 ALTER TABLE Operacao.ContratacaoEvento DROP CONSTRAINT CK_PC04_PontoEvento;
-- Keep the constraint name expected by earlier portal images during the rollout.
IF NOT EXISTS(SELECT 1 FROM sys.check_constraints
 WHERE parent_object_id=OBJECT_ID(N'Operacao.ContratacaoEvento') AND name=N'CK_PC04_DepositoEvento'
  AND is_disabled=0 AND is_not_trusted=0 AND CHARINDEX(N'''PONTO_JUSTIFICAR''',definition)>0)
BEGIN
 IF OBJECT_ID(N'Operacao.CK_PC04_DepositoEvento',N'C') IS NOT NULL
  ALTER TABLE Operacao.ContratacaoEvento DROP CONSTRAINT CK_PC04_DepositoEvento;
 ALTER TABLE Operacao.ContratacaoEvento WITH CHECK ADD CONSTRAINT CK_PC04_DepositoEvento CHECK(
  Acao IN('CRIAR','PREVISTOS','DEPOSITO','HORARIOS','CONFERIR','REVISAR','CANCELAR','TOKEN_GERAR','TOKEN_USAR','HORARIO_SOL','HORARIO_APROV','HORARIO_NEGADO','PONTO_JUSTIFICAR'));
END;
GO

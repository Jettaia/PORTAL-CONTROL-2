/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55961,N'Pré-liberação exige transação externa',1;

DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource='JettaControl.PC04',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
IF @lock<0 THROW 55961,N'Contratações ocupadas',1;

IF COL_LENGTH(N'Operacao.Contratacao',N'PreLiberada') IS NULL
 ALTER TABLE Operacao.Contratacao ADD PreLiberada bit NOT NULL CONSTRAINT DF_PC04_PreLiberada DEFAULT(0);
GO

IF OBJECT_ID(N'Operacao.CK_PC04_PreLiberada',N'C') IS NULL
 ALTER TABLE Operacao.Contratacao WITH CHECK ADD CONSTRAINT CK_PC04_PreLiberada CHECK(
  PreLiberada=0 OR (Status='ABERTA' AND LiberacaoBloqueada=0 AND ValorLiberado IS NULL AND LiberadoEmUtc IS NULL AND PagoEmUtc IS NULL)
 );

IF NOT EXISTS(SELECT 1 FROM sys.check_constraints WHERE name=N'CK_PC04_DepositoEvento'
 AND parent_object_id=OBJECT_ID(N'Operacao.ContratacaoEvento') AND is_disabled=0 AND is_not_trusted=0
 AND CHARINDEX(N'''PRE_LIBERAR''',definition)>0 AND CHARINDEX(N'''PRE_RETIRAR''',definition)>0)
BEGIN
 IF OBJECT_ID(N'Operacao.CK_PC04_DepositoEvento',N'C') IS NOT NULL
  ALTER TABLE Operacao.ContratacaoEvento DROP CONSTRAINT CK_PC04_DepositoEvento;
 ALTER TABLE Operacao.ContratacaoEvento WITH CHECK ADD CONSTRAINT CK_PC04_DepositoEvento CHECK(
  Acao IN('CRIAR','PREVISTOS','DEPOSITO','HORARIOS','CONFERIR','REVISAR','CANCELAR','TOKEN_GERAR','TOKEN_USAR',
   'HORARIO_SOL','HORARIO_APROV','HORARIO_NEGADO','PONTO_JUSTIFICAR','PRE_LIBERAR','PRE_RETIRAR')
 );
END;
GO

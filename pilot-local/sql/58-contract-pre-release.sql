IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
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

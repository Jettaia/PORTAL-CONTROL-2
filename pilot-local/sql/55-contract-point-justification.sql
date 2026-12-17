IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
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
IF OBJECT_ID(N'Operacao.CK_PC04_PontoJustificativaDados',N'C') IS NULL
 ALTER TABLE Operacao.ContratacaoEvento WITH CHECK ADD CONSTRAINT CK_PC04_PontoJustificativaDados CHECK(
  Acao<>'PONTO_JUSTIFICAR' OR (
   COALESCE(JSON_VALUE(DetalhesJson,'$.batida'),'') IN('ENTRADA','SAIDA')
   AND TRY_CONVERT(datetime2(0),JSON_VALUE(DetalhesJson,'$.previsto'),126) IS NOT NULL
   AND TRY_CONVERT(datetime2(0),JSON_VALUE(DetalhesJson,'$.real'),126) IS NOT NULL
   AND COALESCE(LEN(LTRIM(RTRIM(JSON_VALUE(DetalhesJson,'$.motivo')))),0) BETWEEN 1 AND 800
  )
 );
ELSE IF EXISTS(SELECT 1 FROM sys.check_constraints WHERE name=N'CK_PC04_PontoJustificativaDados'
 AND parent_object_id=OBJECT_ID(N'Operacao.ContratacaoEvento') AND (is_disabled=1 OR is_not_trusted=1))
 ALTER TABLE Operacao.ContratacaoEvento WITH CHECK CHECK CONSTRAINT CK_PC04_PontoJustificativaDados;
GO

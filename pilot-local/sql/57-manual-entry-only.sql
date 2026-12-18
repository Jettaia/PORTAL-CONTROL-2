IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55960,N'Entrada manual exige transação externa',1;
IF OBJECT_ID(N'Operacao.ContratacaoHorarioSolicitacao',N'U') IS NULL
 THROW 55960,N'Aprovação de horários não instalada',1;

DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource='JettaControl.PC04',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
IF @lock<0 THROW 55960,N'Contratações ocupadas',1;

IF EXISTS(SELECT 1 FROM sys.columns
 WHERE object_id=OBJECT_ID(N'Operacao.ContratacaoHorarioSolicitacao') AND name=N'SaidaReal' AND is_nullable=0)
BEGIN
 ALTER TABLE Operacao.ContratacaoHorarioSolicitacao DROP CONSTRAINT CK_HorarioSolicitado_Periodo;
 ALTER TABLE Operacao.ContratacaoHorarioSolicitacao ALTER COLUMN SaidaReal datetime2(0) NULL;
 ALTER TABLE Operacao.ContratacaoHorarioSolicitacao WITH CHECK ADD CONSTRAINT CK_HorarioSolicitado_Periodo
  CHECK(SaidaReal IS NULL OR SaidaReal>EntradaReal);
END;
GO

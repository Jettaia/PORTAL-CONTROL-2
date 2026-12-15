IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
IF @@TRANCOUNT=0 THROW 55990,N'Entrada após meia-noite exige transação externa',1;

DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource='JettaControl.PC04',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
IF @lock<0 THROW 55990,N'Contratações ocupadas',1;

IF OBJECT_ID(N'Operacao.CK_PC04_Real',N'C') IS NOT NULL
 ALTER TABLE Operacao.Contratacao DROP CONSTRAINT CK_PC04_Real;
IF OBJECT_ID(N'Operacao.CK_PC04_Real_Overnight',N'C') IS NULL
 ALTER TABLE Operacao.Contratacao WITH CHECK ADD CONSTRAINT CK_PC04_Real_Overnight CHECK(
  (EntradaReal IS NULL OR CONVERT(date,EntradaReal) BETWEEN DataServico AND DATEADD(day,1,DataServico))
  AND (SaidaReal IS NULL OR CONVERT(date,SaidaReal)<=DATEADD(day,1,DataServico))
  AND (EntradaReal IS NULL OR SaidaReal IS NULL OR SaidaReal>EntradaReal)
 );
GO

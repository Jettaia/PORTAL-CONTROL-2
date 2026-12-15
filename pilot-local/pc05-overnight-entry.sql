/*PILOT_GUARD*/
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

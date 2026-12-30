/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55990,N'Janela de ponto exige transação externa',1;

DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource='JettaControl.PC04',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
IF @lock<0 THROW 55990,N'Contratações ocupadas',1;

IF OBJECT_ID(N'Operacao.CK_PC04_Real_PointWindow',N'C') IS NULL
BEGIN
 IF OBJECT_ID(N'Operacao.CK_PC04_Real_Overnight',N'C') IS NOT NULL
  ALTER TABLE Operacao.Contratacao DROP CONSTRAINT CK_PC04_Real_Overnight;

 ALTER TABLE Operacao.Contratacao WITH CHECK ADD CONSTRAINT CK_PC04_Real_PointWindow CHECK(
  (EntradaReal IS NULL OR DATEDIFF(day,DataServico,EntradaReal) BETWEEN 0 AND 1
   OR (EntradaOrigem='TOKEN' AND DATEDIFF(day,DataServico,EntradaReal) BETWEEN -1 AND 2))
  AND (SaidaReal IS NULL OR DATEDIFF(day,DataServico,SaidaReal)<=1
   OR (SaidaOrigem='TOKEN' AND DATEDIFF(day,DataServico,SaidaReal)=2))
 );
END;

-- Keep the earlier runtime's readiness check valid during rollout and rollback.
IF OBJECT_ID(N'Operacao.CK_PC04_Real_Overnight',N'C') IS NULL
 ALTER TABLE Operacao.Contratacao WITH CHECK ADD CONSTRAINT CK_PC04_Real_Overnight
  CHECK(EntradaReal IS NULL OR SaidaReal IS NULL OR SaidaReal>EntradaReal);
GO

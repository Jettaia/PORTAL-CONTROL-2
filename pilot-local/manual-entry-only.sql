/*PILOT_GUARD*/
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

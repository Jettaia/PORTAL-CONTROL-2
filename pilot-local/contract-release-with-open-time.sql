/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55912,N'Liberação com ponto em aberto exige transação externa',1;
IF COL_LENGTH(N'Operacao.Contratacao',N'PreLiberada') IS NULL
 THROW 55912,N'Aplique a migração 58 antes de liberar com ponto em aberto',1;

IF COL_LENGTH(N'Operacao.Contratacao',N'VersaoLiberacaoSemPonto') IS NULL
 ALTER TABLE Operacao.Contratacao ADD VersaoLiberacaoSemPonto int NULL;
GO
IF OBJECT_ID(N'Operacao.CK_PC04_LiberacaoSemPonto',N'C') IS NULL
BEGIN
 ALTER TABLE Operacao.Contratacao DROP CONSTRAINT CK_PC04_Liberacao;
 ALTER TABLE Operacao.Contratacao WITH CHECK ADD CONSTRAINT CK_PC04_Liberacao CHECK(
  (Status='LIBERADA' AND (VersaoLiberacaoSemPonto IS NOT NULL OR (EntradaReal IS NOT NULL AND SaidaReal IS NOT NULL))
   AND ConferidoPor IS NOT NULL AND LiberadoEmUtc IS NOT NULL AND ValorLiberado IS NOT NULL AND ValorLiberado=Valor)
  OR (Status<>'LIBERADA' AND ConferidoPor IS NULL AND LiberadoEmUtc IS NULL AND ValorLiberado IS NULL)
 );
 ALTER TABLE Operacao.Contratacao WITH CHECK ADD CONSTRAINT CK_PC04_LiberacaoSemPonto CHECK(
  VersaoLiberacaoSemPonto IS NULL OR (Status='LIBERADA' AND LiberacaoBloqueada=1 AND PreLiberada=0
   AND VersaoLiberacaoSemPonto BETWEEN 1 AND Versao)
 );
END;

IF NOT ((DB_NAME()='JETTA_CONTROL_PILOTO_LOCAL' OR (LEN(DB_NAME())=34 AND LEFT(DB_NAME(),22)='JETTA_CONTROL_B3_TEST_' AND RIGHT(DB_NAME(),12) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^a-f0-9]%' AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_TEST' AND CONVERT(varchar(1),value)='1'))) AND EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name='JETTA_PILOT_INSTANCE' AND LEN(CONVERT(varchar(64),value))=64)) THROW 55900,N'Destino do piloto recusado',1;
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

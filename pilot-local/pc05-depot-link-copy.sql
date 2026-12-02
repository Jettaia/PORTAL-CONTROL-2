-- Recoverable depot links keep a derivation seed, never the raw credential.
/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55918,N'Recuperacao de links exige transacao externa',1;
IF OBJECT_ID('Operacao.LinkApontamentoPC05','U') IS NULL THROW 55918,N'Links de apontamento obrigatorios',1;
IF COL_LENGTH('Operacao.LinkApontamentoPC05','SementeChave') IS NULL
 ALTER TABLE Operacao.LinkApontamentoPC05 ADD SementeChave char(64) NULL;
GO

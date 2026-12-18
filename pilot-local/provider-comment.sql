/*PILOT_GUARD*/
IF @@TRANCOUNT=0 THROW 55991,N'Comentários de prestador exigem transação externa',1;

IF OBJECT_ID(N'Cadastro.PrestadorComentario',N'U') IS NULL
 CREATE TABLE Cadastro.PrestadorComentario(
  PrestadorId bigint NOT NULL CONSTRAINT PK_PrestadorComentario PRIMARY KEY
   CONSTRAINT FK_PrestadorComentario_Prestador REFERENCES Cadastro.Prestador(PrestadorId),
  Tipo varchar(8) NOT NULL CONSTRAINT CK_PrestadorComentario_Tipo CHECK(Tipo COLLATE Latin1_General_100_BIN2 IN('POSITIVO','NEGATIVO')),
  Texto nvarchar(500) NOT NULL CONSTRAINT CK_PrestadorComentario_Texto CHECK(LEN(LTRIM(RTRIM(Texto)))>0),
  Versao rowversion NOT NULL
 );
GO

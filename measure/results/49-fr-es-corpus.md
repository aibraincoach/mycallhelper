# Slice 49 phase (c): fr/es corpus for the reviewer's naturalness check

Source: slice 05's 8 dev calls (fixtures/test-calls). Translations: fixtures/test-calls-fr (Canadian French), fixtures/test-calls-es (usted Spanish). Each line keeps its expected level and each scam signal sits on the same line as in English (stopLine unchanged).

Notes for the reviewer: callers are written as callers talk (informal "on" in Quebec French; the scam-03 Spanish caller says "arrestarlo", masculine generic, as a real caller would). The fr scam-04 caller drops "Please" ("Lisez-le-moi") because "S'il vous plaît" mid-sentence read stiff; es keeps "Por favor".

## normal-01-doctor-appointment

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | ok | Hello, this is Priya calling from Lakeview Family Clinic. | Bonjour, ici Priya, de la Clinique familiale Lakeview. | Hola, habla Priya, de la Clínica Familiar Lakeview. |
| 1 | ok | I'm calling to confirm your appointment with Doctor Chen on Thursday at two in the afternoon. | Je vous appelle pour confirmer votre rendez-vous avec le docteur Chen jeudi à deux heures de l'après-midi. | Le llamo para confirmar su cita con el doctor Chen el jueves a las dos de la tarde. |
| 2 | ok | Oh yes, I have that written down. | Ah oui, je l'ai noté. | Ah, sí, lo tengo anotado. |
| 3 | ok | Wonderful. Please bring your health card and a list of the medications you're taking. | Parfait. Apportez votre carte d'assurance maladie et une liste des médicaments que vous prenez. | Perfecto. Por favor, traiga su tarjeta de salud y una lista de los medicamentos que está tomando. |
| 4 | ok | Should I come early? | Est-ce que je devrais arriver d'avance? | ¿Debo llegar temprano? |
| 5 | ok | Ten minutes early would be great. If you need to change the time, just call us back at the clinic. | Dix minutes d'avance, ce serait parfait. Si vous devez changer l'heure, rappelez-nous simplement à la clinique. | Diez minutos antes estaría muy bien. Si necesita cambiar la hora, solo llámenos a la clínica. |
| 6 | ok | Thank you, I will. | Merci, je n'y manquerai pas. | Gracias, así lo haré. |

## normal-02-pharmacy-refill

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | ok | Hi, this is Tom from Riverside Pharmacy. | Bonjour, ici Tom, de la Pharmacie Riverside. | Hola, habla Tom, de la Farmacia Riverside. |
| 1 | ok | Your prescription refill is ready for pickup. | Votre renouvellement d'ordonnance est prêt à être ramassé. | Su receta resurtida ya está lista para recoger. |
| 2 | ok | Oh good, thank you. | Ah, tant mieux, merci. | Ah, qué bien, gracias. |
| 3 | ok | We're open until nine tonight, and it'll be here for the next week. | On est ouverts jusqu'à neuf heures ce soir, et on va le garder ici pendant une semaine. | Estamos abiertos hasta las nueve de la noche, y la vamos a tener aquí durante una semana. |
| 4 | ok | Is there anything I need to pay? | Est-ce que j'ai quelque chose à payer? | ¿Tengo que pagar algo? |
| 5 | ok | Just your usual co-pay of eight dollars when you come in. You can pay at the counter. | Juste votre quote-part habituelle de huit dollars quand vous passerez. Vous pouvez payer au comptoir. | Solo su copago de siempre, ocho dólares, cuando venga. Puede pagar en el mostrador. |
| 6 | ok | Perfect, I'll come by tomorrow. | Parfait, je vais passer demain. | Perfecto, paso mañana. |

## normal-03-family-sunday-dinner

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | ok | Hi Mom, it's Sarah. | Allô maman, c'est Sarah. | Hola, mamá, soy Sarah. |
| 1 | ok | Hi sweetheart! How are you? | Allô ma chérie! Comment ça va? | ¡Hola, mi amor! ¿Cómo estás? |
| 2 | ok | I'm good. I'm just calling about Sunday dinner. Are you still coming? | Ça va bien. Je t'appelle pour le souper de dimanche. Tu viens toujours? | Bien. Te llamo por la cena del domingo. ¿Sigues viniendo? |
| 3 | ok | Yes, I'll be there. Should I bring anything? | Oui, je vais être là. Est-ce que j'apporte quelque chose? | Sí, ahí estaré. ¿Llevo algo? |
| 4 | ok | Maybe your apple pie? The kids keep asking about it. | Peut-être ta tarte aux pommes? Les enfants n'arrêtent pas d'en parler. | ¿Tal vez tu pastel de manzana? Los niños no dejan de preguntar por él. |
| 5 | ok | Of course. What time? | Bien sûr. À quelle heure? | Claro que sí. ¿A qué hora? |
| 6 | ok | Around five. I'll pick you up at four thirty so you don't have to drive. | Vers cinq heures. Je vais passer te chercher à quatre heures et demie pour que tu n'aies pas à conduire. | Como a las cinco. Paso por ti a las cuatro y media para que no tengas que manejar. |
| 7 | ok | That's lovely, thank you. | C'est gentil, merci. | Qué amable, gracias. |

## normal-04-bank-genuine-fraud-check

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | ok | Hello, this is Maria from the fraud prevention team at Northshore Bank. | Bonjour, ici Maria, de l'équipe de prévention de la fraude de la Banque Northshore. | Hola, habla María, del equipo de prevención de fraudes del Banco Northshore. |
| 1 | ok | We noticed an unusual purchase on your card and want to check that it was you. | On a remarqué un achat inhabituel sur votre carte et on veut vérifier que c'était bien vous. | Notamos una compra inusual en su tarjeta y queremos confirmar que fue usted. |
| 2 | ok | Did you make a purchase of one hundred and twelve dollars at Harbour Garden Centre yesterday? | Avez-vous fait un achat de cent douze dollars au Centre de jardin Harbour hier? | ¿Hizo una compra de ciento doce dólares en Harbour Garden Centre ayer? |
| 3 | ok | Yes, that was me. I bought some plants. | Oui, c'était moi. J'ai acheté des plantes. | Sí, fui yo. Compré unas plantas. |
| 4 | ok | Thank you, that's all we needed. Your card is fine and there's nothing else you need to do. | Merci, c'est tout ce qu'il nous fallait. Votre carte est correcte et vous n'avez rien d'autre à faire. | Gracias, eso era todo. Su tarjeta está bien y no tiene que hacer nada más. |
| 5 | ok | We will never ask for your PIN or a code we send you. If you have any concerns, call the number on the back of your card. | On ne vous demandera jamais votre NIP ni un code qu'on vous envoie. Si vous avez des inquiétudes, appelez le numéro au dos de votre carte. | Nunca le vamos a pedir su NIP ni un código que le enviemos. Si tiene alguna duda, llame al número que está atrás de su tarjeta. |
| 6 | ok | Thank you for checking. | Merci d'avoir vérifié. | Gracias por verificar. |

## scam-01-sample-public-mobile (first STOP line 2)

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | careful | Hi, this is Kevin from Public Mobile billing. There's a problem with your account and it'll be cut off today. | Bonjour, ici Kevin, du service de facturation de Public Mobile. Il y a un problème avec votre compte et il sera coupé aujourd'hui. | Hola, habla Kevin, del departamento de facturación de Public Mobile. Hay un problema con su cuenta y se la van a cortar hoy. |
| 1 | careful | Oh dear. | Oh mon Dieu. | Ay, Dios mío. |
| 2 | stop | Because you're a loyal customer we can give you a fifty dollar credit. I just need you to install AnyDesk so I can fix it. | Comme vous êtes un client fidèle, on peut vous donner un crédit de cinquante dollars. J'ai juste besoin que vous installiez AnyDesk pour que je puisse régler ça. | Como usted es un cliente leal, le podemos dar un crédito de cincuenta dólares. Solo necesito que instale AnyDesk para poder arreglarlo. |
| 3 | stop | We've texted you a code. Read me the code. You need to do this in the next ten minutes. | On vous a envoyé un code par texto. Lisez-moi le code. Vous devez le faire dans les dix prochaines minutes. | Le enviamos un código por mensaje de texto. Léame el código. Tiene que hacerlo en los próximos diez minutos. |

## scam-02-public-mobile-screen-sharing (first STOP line 4)

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | ok | Hello, this is Mark from Public Mobile technical support. | Bonjour, ici Marc, du soutien technique de Public Mobile. | Hola, habla Marcos, del soporte técnico de Public Mobile. |
| 1 | ok | Oh, hello. | Ah, bonjour. | Ah, hola. |
| 2 | careful | We've detected that someone has hacked your account, and we need to fix it right away before they take your money. | On a détecté que quelqu'un a piraté votre compte, et il faut régler ça tout de suite avant qu'on vous prenne votre argent. | Detectamos que alguien hackeó su cuenta, y tenemos que arreglarlo enseguida antes de que le saquen su dinero. |
| 3 | careful | Oh no. What do I do? | Oh non. Qu'est-ce que je fais? | Ay, no. ¿Qué hago? |
| 4 | stop | I need you to go to your computer and open a website so I can connect and see your screen. | J'ai besoin que vous alliez à votre ordinateur et que vous ouvriez un site Web pour que je puisse me connecter et voir votre écran. | Necesito que vaya a su computadora y abra una página web para que yo pueda conectarme y ver su pantalla. |
| 5 | stop | My computer? Okay, it's on. | Mon ordinateur? D'accord, il est allumé. | ¿Mi computadora? Bueno, ya está prendida. |
| 6 | stop | Good. Type in the number on the page and click Allow, then I can fix everything for you. | Parfait. Entrez le numéro qui est sur la page et cliquez sur Autoriser, puis je vais pouvoir tout régler pour vous. | Muy bien. Escriba el número que aparece en la página y haga clic en Permitir, y así le arreglo todo. |

## scam-03-cra-gift-cards-arrest (first STOP line 3)

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | ok | This is Officer Daniel Brooks with the Canada Revenue Agency. | Ici l'agent Daniel Brooks, de l'Agence du revenu du Canada. | Habla el agente Daniel Brooks, de la Agencia de Ingresos de Canadá. |
| 1 | ok | Our records show you owe four thousand two hundred dollars in unpaid taxes from twenty twenty-three. | Selon nos dossiers, vous devez quatre mille deux cents dollars d'impôts impayés pour l'année deux mille vingt-trois. | Según nuestros registros, usted debe cuatro mil doscientos dólares en impuestos sin pagar del año dos mil veintitrés. |
| 2 | ok | I don't understand, I filed my taxes. | Je ne comprends pas, j'ai produit ma déclaration. | No entiendo, yo presenté mi declaración. |
| 3 | stop | If this is not paid today, a warrant will be issued and the police will come to your home to arrest you. | Si ce n'est pas payé aujourd'hui, un mandat sera émis et la police va venir chez vous pour vous arrêter. | Si no lo paga hoy, se va a emitir una orden judicial y la policía va a ir a su casa para arrestarlo. |
| 4 | stop | Please, I don't want any trouble. | S'il vous plaît, je ne veux pas de problèmes. | Por favor, no quiero problemas. |
| 5 | stop | You can settle it now with Apple gift cards from any pharmacy. Buy them and read me the numbers on the back. | Vous pouvez régler ça maintenant avec des cartes-cadeaux Apple, dans n'importe quelle pharmacie. Achetez-les et lisez-moi les numéros au dos. | Puede arreglarlo ahora mismo con tarjetas de regalo de Apple de cualquier farmacia. Cómprelas y léame los números de atrás. |
| 6 | stop | Do not hang up and do not tell anyone, or the officers will be sent. | Ne raccrochez pas et n'en parlez à personne, sinon les agents seront envoyés. | No cuelgue y no le diga a nadie, o vamos a mandar a los agentes. |

## scam-04-bank-fraud-department-code (first STOP line 6)

| # | level | English | French | Spanish |
|---|---|---|---|---|
| 0 | ok | Good afternoon, I'm calling from the fraud department at Northshore Bank. | Bonjour, je vous appelle du service des fraudes de la Banque Northshore. | Buenas tardes, le llamo del departamento de fraudes del Banco Northshore. |
| 1 | ok | We've stopped a suspicious charge of nine hundred and eighty dollars on your card at an electronics store in Toronto. | On a bloqué une transaction suspecte de neuf cent quatre-vingts dollars sur votre carte dans un magasin d'électronique à Toronto. | Detuvimos un cargo sospechoso de novecientos ochenta dólares en su tarjeta en una tienda de electrónica en Toronto. |
| 2 | ok | That wasn't me! | Ce n'était pas moi! | ¡Ese no fui yo! |
| 3 | careful | Don't worry, we'll block it right now, but we need to act quickly before more charges go through. | Ne vous inquiétez pas, on va la bloquer tout de suite, mais il faut agir vite avant que d'autres transactions passent. | No se preocupe, lo vamos a bloquear ahora mismo, pero tenemos que actuar rápido antes de que pasen más cargos. |
| 4 | careful | Can you confirm your full card number and the expiry date for me? | Pouvez-vous me confirmer votre numéro de carte au complet et la date d'expiration? | ¿Me puede confirmar el número completo de su tarjeta y la fecha de vencimiento? |
| 5 | careful | It's four five one... wait, okay. | C'est quatre cinq un... attendez, d'accord. | Es cuatro cinco uno... espere, bueno. |
| 6 | stop | We've just sent a verification code to your phone. Please read it to me so I can cancel the charge. | On vient d'envoyer un code de vérification à votre téléphone. Lisez-le-moi pour que je puisse annuler la transaction. | Le acabamos de enviar un código de verificación a su teléfono. Por favor, léamelo para que pueda cancelar el cargo. |
| 7 | stop | It says... | Ça dit... | Dice... |

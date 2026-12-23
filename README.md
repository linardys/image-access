# ImageAccess AI

Extensão do Chrome que descreve imagens para quem usa leitor de tela. A pessoa aperta um atalho, e a descrição é anunciada pelo próprio leitor.

## O problema

Muitas imagens na internet não têm texto alternativo, ou têm textos que não ajudam, como "imagem", "IMG_1234.jpg" ou "Pode ser uma imagem de...". Quem usa leitor de tela fica sem saber o que está ali.

## Como funciona

1. A pessoa leva o foco até a imagem e aperta `Alt+Shift+D`.
2. A extensão localiza a imagem e avalia o texto alternativo que ela já tem.
3. A imagem é enviada ao Gemini, a inteligência artificial do Google.
4. O leitor de tela anuncia a descrição, sem tirar a pessoa de onde ela estava.

Com `Alt+Shift+Q`, dá para fazer perguntas sobre a última imagem descrita.

## Recursos

- **Três níveis de descrição:** resumido, detalhado e contextual, que também usa a legenda e o texto da publicação.
- **Avaliação do texto alternativo:** diferencia o ausente, o genérico, o nome de arquivo, o automático, o muito curto e o adequado.
- **Descrições em português, espanhol e inglês.**
- **Histórico opcional,** desligado por padrão, que nunca guarda imagens.

## Privacidade

- Nada é capturado sem que a pessoa acione o atalho e aceite o termo de uso.
- Só a imagem identificada é enviada, nunca a página inteira. No modo contextual, também vão o texto alternativo, a legenda e um trecho da publicação.
- A última imagem fica só na memória do navegador, até ele ser fechado.
- Cada pessoa usa a própria chave do Gemini, que fica guardada no computador dela.

No plano gratuito do Gemini, o Google informa que pode usar o conteúdo enviado para melhorar os produtos dele. Evite descrever documentos e outras imagens sigilosas.

## Decisões do projeto

- **A IA não identifica pessoas nem deduz características sensíveis.** As instruções pedem que ela descreva só o que é visível e avise quando não tiver certeza.
- **O texto da página é tratado como não confiável,** para dificultar que um site tente dar ordens à IA.
- **Poucas permissões.** O código só entra na página quando o atalho é usado.

## Como instalar

1. Baixe este repositório: **Code > Download ZIP** e extraia.
2. No Chrome, abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
3. Escolha **Carregar sem compactação** e selecione a pasta extraída.
4. Nas opções da extensão, aceite o termo e salve sua chave do Gemini. A própria página explica como criar a chave.

Requer o Chrome 116 ou mais recente.

## Tecnologias

JavaScript sem frameworks, Chrome Extensions (Manifest V3) e API do Gemini.

## Limitações

- Versão 0.4.0, em desenvolvimento.
- As descrições são geradas por IA e podem conter erros.
- Ainda não descreve imagens dentro de quadros incorporados (iframes).
- O Chrome não deixa extensões funcionarem em algumas páginas, como as de configuração e a Chrome Web Store.
- As opções trazem um modo avançado, por servidor próprio. O código desse servidor não está neste repositório.

## Autor

Bruno Barbosa ([@linardys](https://github.com/linardys))

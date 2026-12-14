FROM python:3.12-slim
WORKDIR /app
COPY pwa/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY pwa/app.py .
COPY pwa/templates ./templates
COPY pwa/static ./static
# Client Kivy portable servi par le bouton « Serveur » (déploiement Windows).
COPY FPHConnect-windows-beta.zip ./FPHConnect-windows-beta.zip
RUN useradd --system --no-create-home pwa && chown -R pwa:pwa /app
USER pwa
EXPOSE 5000
CMD ["sh", "-c", "waitress-serve --listen=0.0.0.0:${PORT:-5000} app:app"]

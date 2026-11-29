# Voice Battle — Drawings + Fruits-360

Нэмсэн 2 ангилал: **Drawings (30)** болон **Fruits-360 (30)**. Нийт 60 шинэ асуулт, өмнөх 255-тай нийлээд 315.

## Зураг татах (интернет шаардлагатай)

```bash
pip install requests pillow
python download_dataset_images.py
npm install
npm run dev
```

Энэ багцад **зураг файлууд одоогоор ороогүй**. Скрипт Google Quick Draw албан ёсны simplified NDJSON-ээс эхний танигдсан зургийг PNG болгож, Fruits-360 GitHub dataset-ээс жимс, ногооны зургийг татна. Эх сурвалжууд өөрчлөгдөх эсвэл зарим Fruits-360 ангиллын нэр таарахгүй үед алдаа гарч болно. Татсан зургуудаа тоглоомд оруулахаас өмнө шалгаарай.

Quick Draw: https://github.com/googlecreativelab/quickdraw-dataset
Fruits-360: https://github.com/fruits-360/fruits-360-100x100

## Дүрэм

Зөв хариулт → нөгөө тоглогчийн ээлж. PASS → шинэ асуулт, ээлж солигдохгүй, цаг үргэлжилнэ.

## Өмнөх өгөгдөл

Өмнөх 255 асуулт хадгалагдсан. IndexedDB-д хадгалсан хуучин асуултуудыг алдагдуулахгүйгээр шинэ 60 асуулт нэмэгдэнэ.

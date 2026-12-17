# AI20K · Đấu trường ôn thi

Web ôn thi giữa kỳ AI20K Khóa V, giao diện phong cách game đối kháng.

- 1532 câu hỏi, 4 track (Phần chung, Track 1–3), mỗi track 10 bộ khoảng 60 câu.
- 7 dạng câu: một đáp án, nhiều đáp án, đúng/sai, điền chỗ trống, ghép cặp, sắp xếp, tự luận.
- **Luyện công**: chọn xong biết ngay đúng sai, có giải thích, combo và thanh máu.
- **Thi thử**: đồng hồ đếm ngược, đánh dấu câu, tự nộp khi hết giờ, chấm hạng S–D.
- Tiến độ và điểm lưu trong `localStorage` của trình duyệt.

Đề ôn tập soạn từ slide bài giảng, không phải đề thi chính thức.

## Chạy

Trang tĩnh, không cần build. Do trang tải `data/questions.json` nên cần chạy qua web server:

```bash
python -m http.server 8000
# mở http://localhost:8000
```

Deploy được thẳng lên GitHub Pages, Vercel hoặc Netlify.

## Cấu trúc

```
index.html
css/style.css        giao diện
js/fx.js             hiệu ứng (nền tàn lửa, vết chém, chữ đánh trúng…), tắt được bằng nút "Hiệu ứng"
js/app.js            logic: chọn đề, luyện công, thi thử, kết quả
data/questions.json  ngân hàng câu hỏi
```

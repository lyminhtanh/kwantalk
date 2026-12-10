# Danh mục screens KwanTalk

## Quy tắc dùng danh mục (bắt buộc)

- Mỗi phiên PO end-user (novice / cross-platform / long-term) chỉ đi **đúng một luồng `Sxx`** trong một phiên. Không đi hết mọi màn trong một phiên nữa.
- Báo cáo PO phải ghi rõ mã luồng `Sxx` ở đầu báo cáo; báo cáo thiếu mã bị coi là chưa đúng quy trình (ADR `0093-po-end-user-mot-luong.md`).
- Chọn luồng theo vòng quay từ bảng dưới; ghi nhận điểm dễ lẫn đã biết chỉ khi có bằng chứng trong code/test/ADR, kèm nguồn.
- Danh mục lập từ code thật trên `origin/main@046e483`: mọi `page.tsx`, `app-chrome.tsx`, `providers.tsx`, `practice.tsx`, `guide-chat.tsx`, `pomodoro-host.tsx`, các trang con. Route đã kiểm chứng: `/`, `/my-lessons`, `/import`, `/schedule`, `/settings`, `/about`, `/cloud-voice`, `/terms` (8 route, `git ls-tree origin/main src/app/**/page.tsx`).

**Tổng số luồng: 30** (S01–S30). Mỗi luồng = một phiên PO.

## Học / nghe

| Mã | Luồng | Route/file | Bước chính | Điểm dễ lẫn đã biết (bằng chứng) |
|---|---|---|---|---|
| S01 | Trang chủ Học + tiếp tục học | `/` `src/app/page.tsx`; tabbar `app-chrome.tsx:574` | Xem bài tiếp tục, bài mẫu, số câu đến hạn hôm nay → bấm Ôn ngay / mở bài | Badge số ở tab Lịch (`schedule-tab-badge`) dễ đọc nhầm là badge thông báo — `app-chrome.tsx:612-617` |
| S02 | Player toàn màn hình (stage) | `app-chrome.tsx` player dialog (`role=dialog`, `player-transport`, `stage-*`) | Nghe, chuyển câu trước/sau, tốc độ, lặp câu, giữ để đọc, tự chấm | Nhiều nút cùng hàng trên stage; nút giữ-đọc (`hold-to-read`) khó đoán — `app-chrome.tsx` |
| S03 | Mini player + tốc độ/ngủ | `app-chrome.tsx` (`mini-player`, `mini-rate-picker`, `mini-sleep-picker`) | Thu nhỏ player, đổi tốc độ, hẹn giờ ngủ, đóng mini | Picker tốc độ và hẹn giờ ngủ là backdrop riêng, dễ lẫn nhau — `mini-rate-backdrop`/`mini-sleep-backdrop` |
| S04 | Màn kết thúc bài (ended) | `app-chrome.tsx` (`ended`, `player.doneTitle`); `providers.tsx` `PlayEnded` | Xem tóm tắt đúng/chưa/đã bỏ qua → luyện tiếp hoặc đóng | — |
| S05 | Tự chấm khi nghe (giữ/chạm) | `app-chrome.tsx` (`self-grade`, `self-grade-tap`, `holdGrade/gradeHeld`) | Giữ hoặc chạm để tự chấm biết/chưa biết | Cơ chế giữ dễ hiểu nhầm là tạm dừng — `hold-hint` trong `app-chrome.tsx` |

## Thư viện

| Mã | Luồng | Route/file | Bước chính | Điểm dễ lẫn |
|---|---|---|---|---|
| S06 | Thư viện bài + pill lọc | `/my-lessons` `my-lessons/page.tsx` (`count-*`, `library-filter-notice`) | Lọc theo nguồn/trạng thái, xem số đếm, xem thêm | Thông báo lọc (`library-filter-notice`) và nút "xem thêm" dễ bị bỏ qua — ADR 0086/0089 |
| S07 | Thẻ bài: menu ba chấm + tải xuống | `my-lessons/page.tsx` (`lesson-menu`, `lesson-menu-download`, `card-download-btn`, `downloaded-badge`) | Mở menu ba chấm, tải bài về máy, nhận diện badge đã tải | Menu ba chấm lặp chức năng nút tải trên thẻ — ADR 0088/0090 |
| S08 | Câu khó trong thư viện | `my-lessons/page.tsx` (`difficult-*`) | Xem danh sách câu khó, giải thích, xem thêm | Giải thích câu khó nằm sau nút riêng — `difficult-explain` |
| S09 | Xoá bài (xác nhận) | `my-lessons/page.tsx` (`delete-confirm`) | Chọn xoá → đọc xác nhận → xác nhận/huỷ | Nỗi sợ xoá mất hẳn dù có thùng rác — ghi nhận PO #18 (lịch sử phiên) |

## Thêm bài

| Mã | Luồng | Route/file | Bước chính | Điểm dễ lẫn |
|---|---|---|---|---|
| S10 | Thêm bài từ văn bản | `/import` `import/page.tsx` tab `text` | Dán văn bản, tách câu, preview, refine, lưu | Preview vs refine là hai bước riêng (`review-note`/`refine-note`) |
| S11 | Thêm bài từ ghi âm micro | `/import` tab `record`; `import/recording-panel.tsx` (`rec-tip-microphone`, `recording-indicator`) | Cấp quyền mic, ghi, dừng, nghe lại live text | Ghi âm tab/micro không được thu tiếng app phát — `recording-panel.tsx` |
| S12 | Thêm bài từ ghi âm tab trình duyệt | `recording-panel.tsx` (`rec-tip-tab`) | Chọn tab, ghi, dừng | Người dùng hay chọn nhầm nguồn tab thay vì micro — `rec-trip-tab`/`rec-tip-microphone` phân biệt |
| S13 | Thêm bài từ tệp âm thanh | `/import` tab `file`; `recording-panel.tsx` (`audio-file`) | Chọn.file, tải lên, tách câu theo bản ghi | Giới hạn bản ghi (`rec-limit-note`) dễ bị bất ngờ |
| S14 | Import: preview/refine + cảnh báo ngôn ngữ | `import/page.tsx` (`language-warning`, `import-subtitle-hint`, `clean-note`) | Đọc cảnh báo lệch ngôn ngữ, làm sạch, tinh chỉnh cặp câu, lưu | Cảnh báo ngôn ngữ (`language-warning`) chỉ hiện sau khi dán — kiểm chứng bằng mắt |

## Luyện / ôn

| Mã | Luồng | Route/file | Bước chính | Điểm dễ lẫn |
|---|---|---|---|---|
| S15 | Lịch ôn — hôm nay/sắp tới | `/schedule` `schedule/page.tsx` (`schedule-view-today`, `schedule-upcoming-*`, `schedule-due-*`) | Xem việc đến hạn hôm nay, sắp tới, thang ôn (`schedule-ladder`), bấm Ôn ngay | "Lần ôn" vs "phiên ôn" — ADR 0092 đổi nhãn cho người mới |
| S16 | Lịch ôn — đã ôn + lịch tuần | `schedule/page.tsx` (`schedule-history-*`, `schedule-dots-legend`) | Xem lịch sử đã ôn, chấm tuần, xem thêm | Chấm legend (`schedule-dots-legend`) cần đọc chú thích mới hiểu |
| S17 | Practice dialog: pha nghe | `practice.tsx` dialog (`phase=listening`, `practice-seconds-left`) | Nghe câu, đếm ngược, hết lần thử | Đếm ngược theo giây — `practice-seconds-left` |
| S18 | Practice dialog: pha nói + tự chấm | `practice.tsx` (`phase=prompt/answer`, `practice-grade-hint`, `practice-feedback`) | Nghe prompt → nói → hiện đáp án → tự chấm | Tự chấm bằng chạm (`self-grade-tap`) và nút bỏ qua (`practice-skip`) cạnh nhau — ADR 0086 |
| S19 | Practice dialog: kết thúc + cỡ phiên | `practice.tsx` (`phase=done`, `practice-summary`, `practice-session-size-label`); `practice-remaining-due` | Xem tổng kết, chọn số câu mỗi lần ôn cho lần sau | Cỡ phiên áp dụng từ lần sau, không đổi phiên đang chạy — ADR 0090/0091/0092 |

## Trợ lý

| Mã | Luồng | Route/file | Bước chính | Điểm dễ lẫn |
|---|---|---|---|---|
| S20 | Guide chat (panel) | `guide-chat.tsx` (`role=dialog` "Trợ lý hướng dẫn", `guide-ai-answer`) | Mở panel, đặt câu hỏi, đọc trả lời AI | Panel chat mở dạng dialog toàn màn hình trên mobile — `guide-chat.tsx` |
| S21 | Guide chip + thẻ hướng dẫn liên quan | `app-chrome.tsx` (nút mở guide); `guide-setup-card.tsx`, `guide-schedule-card.tsx`, `guide-vault-card.tsx`, `guide-community-card.tsx` | Bấm chip mở trợ lý, xem thẻ setup/lịch/kho/cộng đồng liên quan | Thẻ liên quan chỉ hiện khi có bài viết liên quan — các `*-card.tsx` |
| S22 | Hẹn giờ tập trung (Pomodoro) | `pomodoro-host.tsx` (`role=dialog` "Hẹn giờ tập trung", `pomodoro-close`); chip mở trong `app-chrome.tsx`/cài đặt | Chọn cấu hình phiên tập trung, chạy, đóng | Tên "Hẹn giờ tập trung" khác thuật ngữ Pomodoro người dùng quen — `pomodoro-host.tsx` |

## Cài đặt / Dữ liệu

| Mã | Luồng | Route/file | Bước chính | Điểm dễ lẫn |
|---|---|---|---|---|
| S23 | Cài đặt: nhóm chính + tìm kiếm | `/settings` `settings/page.tsx` (`settings-search`, `settings-no-match`, `settings-reset-search`) | Duyệt các nhóm (Học/Giao diện/Dữ liệu/Nâng cao), gõ ô tìm, đặt lại tìm | Hàng bị lọc ẩn khi tìm không khớp — `settings-no-match` |
| S24 | Cài đặt: popup Thay đổi gần đây + PWA | `settings/page.tsx` (`recent-changes-modal`, `pwa-modal`) | Mở danh sách thay đổi gần đây, đọc popup cài PWA | Hai popup khác loại dễ lẫn — `recent-changes-list` vs `pwa-modal` |
| S25 | Cài đặt: giọng nói / đám mây / nguồn cấp | `settings/page.tsx` (`voice-store`, `cf-toggle`, `cloud-qr`, `feed-setting`) | Chọn giọng đọc, bật giọng đám mây, quét QR nối nguồn cấp | QR nguồn cấp phụ thuộc thiết bị thứ hai — `cloud-qr` |
| S26 | Cài đặt: xoá dữ liệu (xác nhận) | `settings/page.tsx` nhóm `tierData`/danger + imports (`import-file`) | Nhập/xuất dữ liệu, xác nhận xoá | Hộp xác nhận xoá bố cục khác các popup khác — `settings/page.tsx` |
| S27 | Bài học mẫu + nguồn cấp (feed) | `/my-lessons` `feed-section.tsx` (`feed-source`); `page.tsx` (`sample-lesson`) | Mở bài mẫu, xem nguồn cấp của bài | Bài mẫu trông giống bài thật đã lưu — `sample-lesson` vs `recent-lesson` |

## Khác

| Mã | Luồng | Route/file | Bước chính | Điểm dễ lẫn |
|---|---|---|---|---|
| S28 | Điều hướng chung: bottom nav + tabbar | `app-chrome.tsx` (`nav.tabbar`, 4 tab Học/Lịch ôn/Thư viện/Cài đặt) | Chuyển 4 tab Học/Lịch ôn/Thư viện/Cài đặt; nút Thêm bài chỉ ở header (`nav.addLesson`, ẩn khi đang ở `/import`) | Badge Lịch dạng pill `2 câu`/`99+ câu` kèm `aria-label` đầy đủ, tab chỉ sáng khi `pathname` khớp đúng href — `app-chrome.tsx:571-615`, ADR 0096 (một nút Thêm bài ở Thư viện) |
| S29 | Toasts / notices toàn cục | `app-chrome.tsx` (`toast`, `role=status`); `providers.tsx` notice | Đọc thông báo nổi (xoá cặp kèm hoàn tác `undoRemove`, lỗi mic `mic-failure-feedback`) | Toast tự biến mất; thông báo xoá có nút hoàn tác (`toast.pairRemoved`) — `app-chrome.tsx` |
| S30 | Trang phụ: Giới thiệu / Giọng đám mây / Điều khoản | `/about`, `/cloud-voice`, `/terms` (`cloud-voice/page.tsx`, `terms/terms-view.tsx`) | Đọc giới thiệu, trang hướng dẫn giọng đám mây (script SHA `script-sha`), điều khoản | Trang giọng đám mây là trang hướng dẫn cài đặt máy tính, không phải cài đặt trong app — `cloud-voice/page.tsx` |

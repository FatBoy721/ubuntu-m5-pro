// Records raw 1920x1080 NV12 frames from the built-in camera on macOS, for comparison with
// `v4l2-ctl` captures of the same scene on Linux. Build: swiftc -O camgrab.swift -o camgrab
// Run from Terminal (macOS asks for camera permission once): ./camgrab OUT.nv12 [frames] [skip]
import AVFoundation
import Foundation

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }

final class Grab: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    let out: FileHandle, want: Int, skip: Int
    var seen = 0, wrote = 0, first = 0.0, last = 0.0, info = [String: String]()
    let done = DispatchSemaphore(value: 0)
    init(_ path: String, _ want: Int, _ skip: Int) {
        FileManager.default.createFile(atPath: path, contents: nil)
        guard let h = FileHandle(forWritingAtPath: path) else { fail("cannot write \(path)") }
        out = h; self.want = want; self.skip = skip
    }
    func captureOutput(_ o: AVCaptureOutput, didOutput s: CMSampleBuffer, from c: AVCaptureConnection) {
        seen += 1
        guard seen > skip, wrote < want, let pb = CMSampleBufferGetImageBuffer(s) else { return }
        let t = CMSampleBufferGetPresentationTimeStamp(s).seconds
        if wrote == 0 {
            first = t
            for k in [kCVImageBufferYCbCrMatrixKey, kCVImageBufferTransferFunctionKey, kCVImageBufferColorPrimariesKey] {
                if let v = CVBufferCopyAttachment(pb, k, nil) { info[k as String] = "\(v)" }
            }
            info["size"] = "\(CVPixelBufferGetWidth(pb))x\(CVPixelBufferGetHeight(pb))"
        }
        last = t
        CVPixelBufferLockBaseAddress(pb, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
        var frame = Data()
        for p in 0..<2 {
            guard let b = CVPixelBufferGetBaseAddressOfPlane(pb, p) else { return }
            let stride = CVPixelBufferGetBytesPerRowOfPlane(pb, p), w = CVPixelBufferGetWidth(pb)
            for y in 0..<CVPixelBufferGetHeightOfPlane(pb, p) { frame.append(Data(bytes: b + y * stride, count: w)) }
        }
        out.write(frame)
        wrote += 1
        if wrote == want { done.signal() }
    }
}

let a = CommandLine.arguments
guard a.count > 1 else { fail("usage: camgrab OUT.nv12 [frames=45] [skip=120]") }
let ok = DispatchSemaphore(value: 0)
var allowed = false
AVCaptureDevice.requestAccess(for: .video) { allowed = $0; ok.signal() }
ok.wait()
guard allowed else { fail("Camera permission denied. Allow it in System Settings > Privacy & Security > Camera.") }
AVCaptureDevice.centerStageControlMode = .app
AVCaptureDevice.isCenterStageEnabled = false
guard let dev = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .unspecified) else { fail("no built-in camera") }
let session = AVCaptureSession(), vo = AVCaptureVideoDataOutput()
let g = Grab(a[1], a.count > 2 ? Int(a[2])! : 45, a.count > 3 ? Int(a[3])! : 120)
do { session.addInput(try AVCaptureDeviceInput(device: dev)) } catch { fail("camera: \(error)") }
vo.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                    kCVPixelBufferWidthKey as String: 1920, kCVPixelBufferHeightKey as String: 1080]
vo.alwaysDiscardsLateVideoFrames = false
vo.setSampleBufferDelegate(g, queue: DispatchQueue(label: "grab"))
session.sessionPreset = .hd1920x1080
session.addOutput(vo)
session.startRunning()
guard g.done.wait(timeout: .now() + 40) == .success else { fail("timed out after \(g.wrote) frames") }
session.stopRunning()
g.info["fps"] = String(format: "%.2f", Double(g.wrote - 1) / max(g.last - g.first, 0.001))
g.info["portrait"] = "\(AVCaptureDevice.isPortraitEffectEnabled)"
g.info["studioLight"] = "\(AVCaptureDevice.isStudioLightEnabled)"
g.info["centerStage"] = "\(AVCaptureDevice.isCenterStageEnabled)"
g.info["frames"] = "\(g.wrote)"
for (k, v) in g.info.sorted(by: { $0.key < $1.key }) { print("\(k)=\(v)") }
